import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { leads, quotes, serviceRequests } from "../db/schema.js";
import { conflict, invalid, notFound } from "../lib/errors.js";
import { notifyNewQuote, notifyQuoteAccepted } from "../lib/notify.js";
import { proByUser } from "../lib/pros.js";

const UUID = z.string().uuid();

export async function quoteRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // A pro quotes on a request they've unlocked.
  app.post(
    "/requests/:id/quote",
    {
      preHandler: requireAuth,
      schema: {
        params: z.object({ id: UUID }),
        body: z.object({
          priceMinMinor: z.number().int().min(0).max(1_000_000_000),
          priceMaxMinor: z.number().int().min(0).max(1_000_000_000).optional(),
          message: z.string().trim().max(2000).optional(),
        }),
      },
    },
    async (req, reply) => {
      const b = req.body;
      if (b.priceMaxMinor !== undefined && b.priceMaxMinor < b.priceMinMinor) throw invalid("price_max_below_min");
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");

      const [r] = await db.select().from(serviceRequests).where(eq(serviceRequests.id, req.params.id)).limit(1);
      if (!r) throw notFound("request");
      if (r.status !== "open") throw conflict("request_not_open");
      const [lead] = await db
        .select({ id: leads.id, status: leads.status })
        .from(leads)
        .where(and(eq(leads.requestId, r.id), eq(leads.proId, pro.id)))
        .limit(1);
      if (!lead || lead.status !== "unlocked") throw conflict("unlock_lead_first");

      const [q] = await db
        .insert(quotes)
        .values({
          requestId: r.id,
          proId: pro.id,
          leadId: lead.id,
          priceMinMinor: b.priceMinMinor,
          priceMaxMinor: b.priceMaxMinor ?? null,
          message: b.message ?? "",
        })
        .onConflictDoNothing()
        .returning();
      if (!q) throw conflict("already_quoted");

      // Fire-and-forget: email + push the request's customer about the new quote.
      notifyNewQuote(
        {
          requestId: r.id,
          requestTitle: r.title,
          country: r.country,
          customerId: r.customerId,
          proId: pro.id,
          priceMinMinor: q.priceMinMinor,
          priceMaxMinor: q.priceMaxMinor,
        },
        req.userId!,
        (m) => req.log.info({ requestId: r.id, quoteId: q.id }, m),
      );

      return reply.code(201).send({ quote: quoteView(q) });
    },
  );

  // The caller-pro's quotes (list).
  app.get("/quotes/mine", { preHandler: requireAuth }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const rows = await db
      .select({ q: quotes, title: serviceRequests.title, requestStatus: serviceRequests.status })
      .from(quotes)
      .innerJoin(serviceRequests, eq(serviceRequests.id, quotes.requestId))
      .where(eq(quotes.proId, pro.id))
      .orderBy(desc(quotes.createdAt))
      .limit(100);
    return { quotes: rows.map((x) => ({ ...quoteView(x.q), requestTitle: x.title, requestStatus: x.requestStatus })) };
  });

  // Pro withdraws their own quote (frees the one-active slot).
  app.post("/quotes/:id/withdraw", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const [q] = await db
      .update(quotes)
      .set({ status: "withdrawn", respondedAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(quotes.id, req.params.id), eq(quotes.proId, pro.id), eq(quotes.status, "sent")))
      .returning();
    if (!q) throw conflict("quote_not_withdrawable");
    return { quote: quoteView(q) };
  });

  // Customer accepts a quote → hires that pro, request becomes `matched`.
  app.post("/quotes/:id/accept", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ q: quotes, r: serviceRequests })
        .from(quotes)
        .innerJoin(serviceRequests, eq(serviceRequests.id, quotes.requestId))
        .where(eq(quotes.id, req.params.id))
        .for("update")
        .limit(1);
      if (!row || row.r.customerId !== req.userId) throw notFound("quote");
      if (row.q.status !== "sent") throw conflict("quote_not_acceptable");
      if (row.r.status !== "open" && row.r.status !== "matched") throw conflict("request_closed");

      const [q] = await tx
        .update(quotes)
        .set({ status: "accepted", respondedAt: sql`now()`, updatedAt: sql`now()` })
        .where(eq(quotes.id, row.q.id))
        .returning();
      await tx
        .update(serviceRequests)
        .set({ status: "matched", hiredProId: row.q.proId, hiredQuoteId: row.q.id, updatedAt: sql`now()` })
        .where(eq(serviceRequests.id, row.r.id));
      return { quote: q, requestId: row.r.id, requestTitle: row.r.title, customerId: row.r.customerId, proId: row.q.proId };
    });

    // Fire-and-forget: email + push the hired pro's user.
    notifyQuoteAccepted(
      { requestId: result.requestId, requestTitle: result.requestTitle, proId: result.proId, customerId: result.customerId },
      req.userId!,
      (m) => req.log.info({ requestId: result.requestId, quoteId: result.quote.id }, m),
    );

    return { quote: quoteView(result.quote) };
  });

  // Customer declines a specific quote.
  app.post("/quotes/:id/decline", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [row] = await db
      .select({ q: quotes, customerId: serviceRequests.customerId })
      .from(quotes)
      .innerJoin(serviceRequests, eq(serviceRequests.id, quotes.requestId))
      .where(eq(quotes.id, req.params.id))
      .limit(1);
    if (!row || row.customerId !== req.userId) throw notFound("quote");
    if (row.q.status !== "sent") throw conflict("quote_not_declinable");
    const [q] = await db
      .update(quotes)
      .set({ status: "declined", respondedAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(quotes.id, row.q.id), eq(quotes.status, "sent")))
      .returning();
    if (!q) throw conflict("quote_not_declinable");
    return { quote: quoteView(q) };
  });
}

type QuoteRow = typeof quotes.$inferSelect;
export function quoteView(q: QuoteRow) {
  return {
    id: q.id,
    requestId: q.requestId,
    proId: q.proId,
    priceMinMinor: q.priceMinMinor,
    priceMaxMinor: q.priceMaxMinor,
    message: q.message,
    status: q.status,
    createdAt: q.createdAt.toISOString(),
  };
}
