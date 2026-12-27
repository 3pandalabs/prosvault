import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { categories, leads, serviceRequests } from "../db/schema.js";
import { env } from "../env.js";
import { blockedEitherWay, notBlocked } from "../lib/blocks.js";
import { conflict, notFound } from "../lib/errors.js";
import { leadPriceMinor } from "../lib/leadPricing.js";
import { proByUser } from "../lib/pros.js";

const UUID = z.string().uuid();

export async function leadRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // The caller-pro's leads. Teaser fields always; customer contact only once
  // the lead is unlocked. `priceToUnlockMinor` is what unlocking will cost now.
  app.get(
    "/leads/mine",
    { preHandler: requireAuth, schema: { querystring: z.object({ status: z.enum(["available", "unlocked", "passed", "expired"]).optional() }) } },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      const conds = [eq(leads.proId, pro.id), notBlocked(serviceRequests.customerId, req.userId!)];
      if (req.query.status) conds.push(eq(leads.status, req.query.status));
      const rows = await db
        .select({
          lead: leads,
          r: serviceRequests,
          categorySlug: categories.slug,
          categoryName: categories.name,
          leadPriceOverride: categories.leadPriceMinorOverride,
          // B5: how many OTHER pros also got this lead (same request, minus self).
          othersOnLead: sql<number>`(select count(*) from ${leads} l2 where l2.request_id = ${leads.requestId}) - 1`,
        })
        .from(leads)
        .innerJoin(serviceRequests, eq(serviceRequests.id, leads.requestId))
        .innerJoin(categories, eq(categories.id, serviceRequests.categoryId))
        .where(and(...conds))
        .orderBy(desc(leads.createdAt))
        .limit(100);
      return {
        leads: rows.map((x) => leadView(x.lead, x.r, { slug: x.categorySlug, name: x.categoryName }, x.leadPriceOverride, Number(x.othersOnLead))),
        paymentsEnabled: env.PAYMENTS_ENABLED,
        walletBalanceMinor: pro.walletBalanceMinor,
      };
    },
  );

  // Unlock: reveals the customer's contact and enables a quote. Charges the
  // wallet only when PAYMENTS_ENABLED (else free, chargeMinor = 0). Idempotent:
  // an already-unlocked lead returns the contact again without re-charging.
  app.post("/leads/:id/unlock", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");

    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          lead: leads,
          r: serviceRequests,
          leadPriceOverride: categories.leadPriceMinorOverride,
        })
        .from(leads)
        .innerJoin(serviceRequests, eq(serviceRequests.id, leads.requestId))
        .innerJoin(categories, eq(categories.id, serviceRequests.categoryId))
        .where(and(eq(leads.id, req.params.id), eq(leads.proId, pro.id)))
        .for("update")
        .limit(1);
      if (!row) throw notFound("lead");
      // Hidden from GET /leads/mine too; a 404 keeps the block itself private.
      if (await blockedEitherWay(req.userId!, row.r.customerId, tx)) throw notFound("lead");
      if (row.lead.status === "unlocked") return row; // idempotent
      if (row.lead.status !== "available") throw conflict("lead_not_available");
      if (row.r.status !== "open") throw conflict("request_not_open");

      // A2 charge-on-response: unlocking is FREE. Freeze the would-be price; the
      // charge only fires when the customer first responds (see lib/leadCharge).
      const priceMinor = env.PAYMENTS_ENABLED ? leadPriceMinor(row.r.country, row.leadPriceOverride) : 0;
      const [updated] = await tx
        .update(leads)
        .set({ status: "unlocked", unlockedAt: sql`now()`, priceMinor })
        .where(eq(leads.id, row.lead.id))
        .returning();
      return { ...row, lead: updated };
    });

    return {
      lead: { id: result.lead.id, status: result.lead.status, chargeMinor: result.lead.chargeMinor, priceMinor: result.lead.priceMinor },
      contact: { name: result.r.contactName, phone: result.r.contactPhone },
      request: { id: result.r.id, title: result.r.title },
    };
  });

  app.post("/leads/:id/pass", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const [updated] = await db
      .update(leads)
      .set({ status: "passed" })
      .where(and(eq(leads.id, req.params.id), eq(leads.proId, pro.id), eq(leads.status, "available")))
      .returning({ id: leads.id, status: leads.status });
    if (!updated) throw conflict("lead_not_available");
    return { lead: updated };
  });
}

type LeadRow = typeof leads.$inferSelect;
type RequestRow = typeof serviceRequests.$inferSelect;

function leadView(lead: LeadRow, r: RequestRow, cat: { slug: string; name: string }, leadPriceOverride: number | null, othersOnLead = 0) {
  const unlocked = lead.status === "unlocked";
  return {
    id: lead.id,
    status: lead.status,
    createdAt: lead.createdAt.toISOString(),
    chargeMinor: lead.chargeMinor,
    // Charge-on-response (A2): the frozen would-be charge + when it actually fired.
    priceMinor: lead.priceMinor,
    chargedAt: lead.chargedAt?.toISOString() ?? null,
    // Lead refund (A1): non-null once the unlock charge was credited back.
    refundedAt: lead.refundedAt?.toISOString() ?? null,
    refundReason: lead.refundReason,
    // B5: other pros who also received this lead (never negative).
    othersOnLead: Math.max(0, othersOnLead),
    priceToUnlockMinor: leadPriceMinor(r.country, leadPriceOverride),
    request: {
      id: r.id,
      title: r.title,
      description: r.description,
      category: cat,
      country: r.country,
      city: r.city,
      area: r.area,
      timing: r.timing,
      budgetMinMinor: r.budgetMinMinor,
      budgetMaxMinor: r.budgetMaxMinor,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      // Contact only after unlocking.
      contact: unlocked ? { name: r.contactName, phone: r.contactPhone } : null,
    },
  };
}
