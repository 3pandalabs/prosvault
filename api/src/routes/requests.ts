import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { categories, leads, proProfiles, quotes, serviceRequests, users } from "../db/schema.js";
import { assertEmailVerified } from "../lib/emailVerification.js";
import { invalid, notFound } from "../lib/errors.js";
import { matchProsForRequest } from "../lib/matching.js";
import { notifyNewLead } from "../lib/notify.js";
import { registerRateLimit } from "../plugins/rateLimit.js";
import { selectClientKey } from "../lib/clientKey.js";
import { env } from "../env.js";
import { verifyTurnstile } from "../lib/turnstile.js";

const UUID = z.string().uuid();
const REQUEST_TTL_DAYS = 21;
const MINUTE = 60_000;

export async function requestRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Post a job. Fans out leads to matching pros in the same transaction.
  app.post(
    "/requests",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 30, timeWindow: 60 * MINUTE, keyGenerator: (req) => `user:${req.userId}` } },
      schema: {
        body: z.object({
          categoryId: UUID,
          title: z.string().trim().min(4).max(140),
          description: z.string().trim().max(4000).optional(),
          city: z.string().trim().min(1).max(120),
          area: z.string().trim().min(1).max(40).optional(),
          lat: z.number().min(-90).max(90).optional(),
          lng: z.number().min(-180).max(180).optional(),
          budgetMinMinor: z.number().int().min(0).max(1_000_000_000).optional(),
          budgetMaxMinor: z.number().int().min(0).max(1_000_000_000).optional(),
          timing: z.enum(["urgent", "within_week", "flexible"]).default("flexible"),
          photoKeys: z.array(z.string().max(300)).max(10).default([]),
          contactName: z.string().trim().min(1).max(120),
          contactPhone: z.string().trim().min(7).max(20),
          turnstileToken: z.string().max(2048).optional(),
        }),
      },
    },
    async (req, reply) => {
      if (!(await verifyTurnstile(req.body.turnstileToken, selectClientKey(req, env.INTERNAL_SHARED_SECRET), "post_job", (m) => req.log.warn(m)))) {
        return reply.code(403).send({ error: "bot_check_failed", code: "FORBIDDEN" });
      }
      await assertEmailVerified(req.userId!);
      const b = req.body;
      if (b.budgetMinMinor !== undefined && b.budgetMaxMinor !== undefined && b.budgetMaxMinor < b.budgetMinMinor) {
        throw invalid("budget_max_below_min");
      }
      const [u] = await db.select({ country: users.country }).from(users).where(eq(users.id, req.userId!)).limit(1);
      if (!u) throw notFound("account");
      const [cat] = await db.select({ id: categories.id }).from(categories).where(and(eq(categories.id, b.categoryId), eq(categories.active, true))).limit(1);
      if (!cat) throw invalid("unknown_category");

      const { request, proIds } = await db.transaction(async (tx) => {
        const [r] = await tx
          .insert(serviceRequests)
          .values({
            customerId: req.userId!,
            categoryId: b.categoryId,
            country: u.country,
            title: b.title,
            description: b.description ?? "",
            city: b.city,
            area: b.area ?? null,
            lat: b.lat ?? null,
            lng: b.lng ?? null,
            budgetMinMinor: b.budgetMinMinor ?? null,
            budgetMaxMinor: b.budgetMaxMinor ?? null,
            timing: b.timing,
            photoKeys: b.photoKeys,
            contactName: b.contactName,
            contactPhone: b.contactPhone,
            expiresAt: new Date(Date.now() + REQUEST_TTL_DAYS * 24 * 60 * 60 * 1000),
          })
          .returning();
        const proIds = await matchProsForRequest(tx, { country: r.country, categoryId: r.categoryId, city: r.city, area: r.area, customerId: r.customerId });
        if (proIds.length) {
          await tx.insert(leads).values(proIds.map((proId) => ({ requestId: r.id, proId })));
        }
        return { request: r, proIds };
      });

      // Fire-and-forget: email + push each matched pro's user (no contact leaked).
      notifyNewLead(
        {
          id: request.id,
          categoryId: request.categoryId,
          title: request.title,
          city: request.city,
          area: request.area,
          timing: request.timing,
          budgetMinMinor: request.budgetMinMinor,
          budgetMaxMinor: request.budgetMaxMinor,
          country: request.country,
          customerId: request.customerId,
        },
        proIds,
        (m) => req.log.info({ requestId: request.id }, m),
      );

      return reply.code(201).send({ request: requestView(request), matchedPros: proIds.length });
    },
  );

  // The customer's own requests (list), each with a quote count.
  app.get("/requests/mine", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select({
        r: serviceRequests,
        quoteCount: sql<number>`(select count(*) from ${quotes} q where q.request_id = ${serviceRequests.id} and q.status in ('sent','accepted'))`,
      })
      .from(serviceRequests)
      .where(eq(serviceRequests.customerId, req.userId!))
      .orderBy(desc(serviceRequests.createdAt))
      .limit(100);
    return { requests: rows.map((x) => ({ ...requestView(x.r), quoteCount: Number(x.quoteCount) })) };
  });

  // Full detail for the owner: the request + every quote with the quoting pro.
  app.get("/requests/:id", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [r] = await db.select().from(serviceRequests).where(eq(serviceRequests.id, req.params.id)).limit(1);
    // 404 (not 403) for someone else's request: no existence oracle.
    if (!r || r.customerId !== req.userId) throw notFound("request");
    const qs = await db
      .select({
        id: quotes.id,
        proId: quotes.proId,
        businessName: proProfiles.businessName,
        proVerified: sql<boolean>`${proProfiles.verification} = 'verified'`,
        ratingAvg: proProfiles.ratingAvg,
        ratingCount: proProfiles.ratingCount,
        priceMinMinor: quotes.priceMinMinor,
        priceMaxMinor: quotes.priceMaxMinor,
        message: quotes.message,
        status: quotes.status,
        createdAt: quotes.createdAt,
      })
      .from(quotes)
      .innerJoin(proProfiles, eq(proProfiles.id, quotes.proId))
      .where(eq(quotes.requestId, r.id))
      .orderBy(desc(quotes.createdAt));
    return {
      request: requestView(r),
      quotes: qs.map((q) => ({
        ...q,
        rating: { avg: Math.round(q.ratingAvg * 10) / 10, count: q.ratingCount },
        ratingAvg: undefined,
        ratingCount: undefined,
        createdAt: q.createdAt.toISOString(),
      })),
    };
  });

  // Close a request (no more quotes wanted). Idempotent-ish: only open/matched close.
  app.post("/requests/:id/close", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [r] = await db
      .update(serviceRequests)
      .set({ status: "closed", updatedAt: sql`now()` })
      .where(and(eq(serviceRequests.id, req.params.id), eq(serviceRequests.customerId, req.userId!), sql`status in ('open','matched')`))
      .returning();
    if (!r) throw notFound("request");
    return { request: requestView(r) };
  });
}

type RequestRow = typeof serviceRequests.$inferSelect;
export function requestView(r: RequestRow) {
  return {
    id: r.id,
    categoryId: r.categoryId,
    country: r.country,
    title: r.title,
    description: r.description,
    city: r.city,
    area: r.area,
    budgetMinMinor: r.budgetMinMinor,
    budgetMaxMinor: r.budgetMaxMinor,
    timing: r.timing,
    photoKeys: r.photoKeys,
    status: r.status,
    hiredProId: r.hiredProId,
    hiredQuoteId: r.hiredQuoteId,
    expiresAt: r.expiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
  };
}
