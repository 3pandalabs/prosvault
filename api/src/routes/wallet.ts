import { desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { walletEntries } from "../db/schema.js";
import { env } from "../env.js";
import { DomainError, notFound } from "../lib/errors.js";
import { proByUser } from "../lib/pros.js";
import { regionFor } from "../lib/region.js";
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
      entries: entries.map((e) => ({ ...e, id: Number(e.id), createdAt: e.createdAt.toISOString() })),
    };
  });

  // Start a top-up. While PAYMENTS_ENABLED is off (or no gateway is wired) this
  // returns PAYMENTS_DISABLED (409). The seam (payments/provider.ts) is where
  // Razorpay (IN) / Stripe (US) will plug in.
  app.post(
    "/wallet/topup",
    { preHandler: requireAuth, schema: { body: z.object({ amountMinor: z.number().int().min(1).max(10_000_000) }) } },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      if (!env.PAYMENTS_ENABLED) throw new DomainError("PAYMENTS_DISABLED", "payments_disabled");
      const cfg = regionFor(pro.country);
      if (req.body.amountMinor < cfg.minTopupMinor) throw new DomainError("VALIDATION", "below_min_topup", { minTopupMinor: cfg.minTopupMinor });
      const intent = await topupProvider().createTopupIntent({ proId: pro.id, amountMinor: req.body.amountMinor, country: pro.country });
      return { intent };
    },
  );
}
