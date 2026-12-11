import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { walletEntries, walletTopups } from "../db/schema.js";
import { env } from "../env.js";
import { DomainError, notFound } from "../lib/errors.js";
import { proByUser } from "../lib/pros.js";
import { regionFor } from "../lib/region.js";
import { computeGst } from "../payments/gst.js";
import { topupProvider } from "../payments/provider.js";

export async function walletRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // The caller-pro's prepaid lead-credit wallet: balance + recent ledger.
  app.get("/wallet", { preHandler: requireAuth }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const entries = await db
      .select({ id: walletEntries.id, kind: walletEntries.kind, amountMinor: walletEntries.amountMinor, balanceAfterMinor: walletEntries.balanceAfterMinor, note: walletEntries.note, createdAt: walletEntries.createdAt })
      .from(walletEntries)
      .where(eq(walletEntries.proId, pro.id))
      .orderBy(desc(walletEntries.id))
      .limit(100);
    const cfg = regionFor(pro.country);
    return {
      balanceMinor: pro.walletBalanceMinor,
      currency: cfg.currency,
      paymentsEnabled: env.PAYMENTS_ENABLED,
      minTopupMinor: cfg.minTopupMinor,
      // GST rate the pro's top-ups attract (IN only; US = 0), so the client can
      // preview the amount + GST + total before starting a top-up.
      gstRateBps: pro.country === "IN" ? env.GST_RATE_BPS : 0,
      entries: entries.map((e) => ({ ...e, id: Number(e.id), createdAt: e.createdAt.toISOString() })),
    };
  });

  // Start a top-up. While PAYMENTS_ENABLED is off (or the region's gateway keys
  // are unset) the selected provider is `disabled` and this returns
  // PAYMENTS_DISABLED (409). Otherwise it creates a pending `wallet_topups` row,
  // asks the gateway (Razorpay IN / Stripe US) for an intent, records the gateway
  // reference, and returns everything the client needs to complete payment. The
  // wallet is credited later, only on the signed webhook (routes/webhooks.ts).
  //
  // GST: a top-up is a single taxable supply. IN top-ups add GST_RATE_BPS on top;
  // US top-ups carry no Indian GST (gstMinor = 0). The pro is charged totalMinor
  // and credited amountMinor of lead credits.
  app.post(
    "/wallet/topup",
    { preHandler: requireAuth, schema: { body: z.object({ amountMinor: z.number().int().min(1).max(10_000_000) }) } },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      if (!env.PAYMENTS_ENABLED) throw new DomainError("PAYMENTS_DISABLED", "payments_disabled");
      const cfg = regionFor(pro.country);
      if (req.body.amountMinor < cfg.minTopupMinor) throw new DomainError("VALIDATION", "below_min_topup", { minTopupMinor: cfg.minTopupMinor });

      const provider = topupProvider(pro.country);
      if (provider.name === "disabled") throw new DomainError("PAYMENTS_DISABLED", "payments_disabled");

      const amountMinor = req.body.amountMinor;
      const rateBps = pro.country === "IN" ? env.GST_RATE_BPS : 0;
      const gst = computeGst(amountMinor, rateBps);

      const [topup] = await db
        .insert(walletTopups)
        .values({
          proId: pro.id,
          country: pro.country,
          provider: provider.name as "razorpay" | "stripe",
          amountMinor,
          gstMinor: gst.gstMinor,
          totalMinor: gst.totalMinor,
          gstRateBps: gst.rateBps,
          status: "pending",
        })
        .returning({ id: walletTopups.id });

      const intent = await provider.createTopupIntent({
        topupId: topup.id,
        proId: pro.id,
        country: pro.country,
        amountMinor,
        chargeMinor: gst.totalMinor,
      });

      await db.update(walletTopups).set({ providerRef: intent.reference, updatedAt: sql`now()` }).where(eq(walletTopups.id, topup.id));

      return {
        topupId: topup.id,
        provider: intent.provider,
        currency: cfg.currency,
        amountMinor,
        gstMinor: gst.gstMinor,
        totalMinor: gst.totalMinor,
        gstRateBps: gst.rateBps,
        redirectUrl: intent.redirectUrl,
        razorpay: intent.razorpay ?? null,
        stripe: intent.stripe ?? null,
      };
    },
  );

  // The pro's paid top-ups, newest first, with GST breakdown + invoice number.
  // These are the GST invoices (IN) / receipts (US) the pro can reconcile against.
  app.get("/wallet/invoices", { preHandler: requireAuth }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const cfg = regionFor(pro.country);
    const rows = await db
      .select({
        id: walletTopups.id,
        invoiceNumber: walletTopups.invoiceNumber,
        provider: walletTopups.provider,
        amountMinor: walletTopups.amountMinor,
        gstMinor: walletTopups.gstMinor,
        totalMinor: walletTopups.totalMinor,
        gstRateBps: walletTopups.gstRateBps,
        paidAt: walletTopups.paidAt,
      })
      .from(walletTopups)
      .where(and(eq(walletTopups.proId, pro.id), eq(walletTopups.status, "paid")))
      .orderBy(desc(walletTopups.paidAt))
      .limit(200);
    return {
      currency: cfg.currency,
      gstNumber: env.GST_NUMBER || null,
      invoices: rows.map((r) => ({ ...r, paidAt: r.paidAt ? r.paidAt.toISOString() : null })),
    };
  });
}
