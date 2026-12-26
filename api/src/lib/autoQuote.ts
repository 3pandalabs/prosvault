import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { autoQuoteRules, categories, leads, proProfiles, quotes } from "../db/schema.js";
import { env } from "../env.js";
import { leadPriceMinor } from "./leadPricing.js";
import { notifyNewQuote } from "./notify.js";

export type Log = (msg: string) => void;

interface AutoQuoteRequest {
  id: string;
  categoryId: string;
  country: string;
  title: string;
  customerId: string;
}

// For a freshly-posted request (whose leads were just created for `proIds`), send
// an instant auto-quote from every pro that has an enabled rule covering this
// category. Each pro is handled in its own transaction so one failure can't drop
// the rest. Returns the number of auto-quotes actually sent. Mirrors the manual
// unlock (A2: free, price frozen) + quote-send path exactly.
export async function sendAutoQuotes(request: AutoQuoteRequest, proIds: string[], log: Log): Promise<number> {
  if (proIds.length === 0) return 0;

  const rules = await db
    .select({
      proId: autoQuoteRules.proId,
      priceMinMinor: autoQuoteRules.priceMinMinor,
      priceMaxMinor: autoQuoteRules.priceMaxMinor,
      message: autoQuoteRules.message,
      categoryIds: autoQuoteRules.categoryIds,
    })
    .from(autoQuoteRules)
    .where(and(inArray(autoQuoteRules.proId, proIds), eq(autoQuoteRules.enabled, true)));

  const applicable = rules.filter((r) => r.categoryIds.length === 0 || r.categoryIds.includes(request.categoryId));
  if (applicable.length === 0) return 0;

  // Per-category lead price override, for the frozen price when payments are on.
  const [cat] = await db
    .select({ override: categories.leadPriceMinorOverride })
    .from(categories)
    .where(eq(categories.id, request.categoryId))
    .limit(1);
  const frozenPrice = env.PAYMENTS_ENABLED ? leadPriceMinor(request.country, cat?.override ?? null) : 0;

  let sent = 0;
  for (const rule of applicable) {
    try {
      const quoteId = await db.transaction(async (tx) => {
        // Lock this pro's lead; only auto-quote a still-available one (the pro may
        // have already acted manually, or a prior run already auto-quoted).
        const [lead] = await tx
          .select({ id: leads.id, status: leads.status })
          .from(leads)
          .where(and(eq(leads.requestId, request.id), eq(leads.proId, rule.proId)))
          .for("update")
          .limit(1);
        if (!lead || lead.status !== "available") return null;

        // A2: unlock is free; freeze the would-be charge (0 while payments off).
        await tx.update(leads).set({ status: "unlocked", unlockedAt: sql`now()`, priceMinor: frozenPrice }).where(eq(leads.id, lead.id));

        const [q] = await tx
          .insert(quotes)
          .values({
            requestId: request.id,
            proId: rule.proId,
            leadId: lead.id,
            priceMinMinor: rule.priceMinMinor,
            priceMaxMinor: rule.priceMaxMinor,
            message: rule.message,
          })
          .onConflictDoNothing()
          .returning({ id: quotes.id, priceMinMinor: quotes.priceMinMinor, priceMaxMinor: quotes.priceMaxMinor });
        if (!q) return null; // already had a live quote

        // An auto-quote is instant, so it always counts as a fast response (C1).
        await tx
          .update(proProfiles)
          .set({
            respondedLeadsCount: sql`${proProfiles.respondedLeadsCount} + 1`,
            fastResponseCount: sql`${proProfiles.fastResponseCount} + 1`,
            updatedAt: sql`now()`,
          })
          .where(eq(proProfiles.id, rule.proId));
        return q;
      });

      if (quoteId) {
        sent++;
        notifyNewQuote(
          {
            requestId: request.id,
            requestTitle: request.title,
            country: request.country,
            customerId: request.customerId,
            proId: rule.proId,
            priceMinMinor: quoteId.priceMinMinor,
            priceMaxMinor: quoteId.priceMaxMinor,
          },
          "", // system-sent on the pro's behalf (no acting user; never equals a customerId)
          (m) => log(`auto-quote: ${m}`),
        );
      }
    } catch (err) {
      log(`auto-quote failed for pro ${rule.proId}: ${String(err)}`);
    }
  }
  if (sent) log(`sent ${sent} auto-quote(s) for request ${request.id}`);
  return sent;
}

// Fire-and-forget wrapper: never blocks or fails the post-a-job request path.
export function autoQuoteForNewLeads(request: AutoQuoteRequest, proIds: string[], log: Log): void {
  void sendAutoQuotes(request, proIds, log).catch((err) => log(`auto-quote sweep failed: ${String(err)}`));
}
