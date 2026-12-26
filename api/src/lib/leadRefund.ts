import { and, eq, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import { db, type Tx } from "../db/index.js";
import { conversations, LEAD_REFUND_REASONS, leads, messages, quotes } from "../db/schema.js";
import { applyWalletDelta } from "./wallet.js";

export type LeadRefundReason = (typeof LEAD_REFUND_REASONS)[number];

// How long after unlock a lead with no customer reply counts as ghosted. Admins
// can override per sweep; this is the default window ("Fair Shot", A1).
export const DEFAULT_GHOST_HOURS = 72;

// Credit an unlocked lead's unlock charge back to the pro's wallet (an append-only
// "refund" ledger entry) and mark the lead refunded. Idempotent and self-locking:
// locks the lead row FOR UPDATE, so a lead that is not unlocked or already refunded
// is left untouched and returns false. While payments are off chargeMinor is 0, so
// the credit is a genuine 0-amount ledger row recording the Fair Shot event.
// MUST run inside a db.transaction (the wallet row is locked by applyWalletDelta).
export async function refundLeadTx(tx: Tx, leadId: string, reason: LeadRefundReason, note?: string): Promise<boolean> {
  const [lead] = await tx
    .select({ id: leads.id, proId: leads.proId, chargeMinor: leads.chargeMinor, status: leads.status, refundedAt: leads.refundedAt })
    .from(leads)
    .where(eq(leads.id, leadId))
    .for("update")
    .limit(1);
  if (!lead || lead.status !== "unlocked" || lead.refundedAt) return false;

  await applyWalletDelta(tx, lead.proId, lead.chargeMinor, "refund", {
    refType: "lead",
    refId: lead.id,
    note: note ?? `Lead refund: ${reason}`,
  });
  await tx.update(leads).set({ refundedAt: sql`now()`, refundReason: reason }).where(eq(leads.id, leadId));
  return true;
}

// Ghosted = an unlocked, not-yet-refunded lead whose customer never replied to this
// pro within `cutoffHours`: no quote the customer responded to (accept/decline) and
// no customer-authored message in the (request, pro) conversation.
export async function findGhostedLeadIds(cutoffHours: number, limit = 500): Promise<string[]> {
  const rows = await db
    .select({ id: leads.id })
    .from(leads)
    .where(
      and(
        eq(leads.status, "unlocked"),
        isNull(leads.refundedAt),
        // A2: only leads that were actually charged are worth refunding. Under
        // charge-on-response an un-responded (ghosted) lead is never charged, so
        // this makes the sweep a correct no-op for it rather than a 0 refund.
        isNotNull(leads.chargedAt),
        sql`${leads.unlockedAt} < now() - make_interval(hours => ${cutoffHours})`,
        notExists(
          db.select({ x: sql`1` }).from(quotes).where(and(eq(quotes.leadId, leads.id), isNotNull(quotes.respondedAt))),
        ),
        notExists(
          db
            .select({ x: sql`1` })
            .from(messages)
            .innerJoin(conversations, eq(conversations.id, messages.conversationId))
            .where(
              and(
                eq(conversations.requestId, leads.requestId),
                eq(conversations.proId, leads.proId),
                eq(messages.senderId, conversations.customerId),
              ),
            ),
        ),
      ),
    )
    .orderBy(leads.unlockedAt)
    .limit(limit);
  return rows.map((r) => r.id);
}

// Refund every currently-ghosted lead, each in its own transaction so one failure
// doesn't roll back the rest. No scheduler exists yet, so this is admin-triggered
// (POST /admin/leads/refund-ghosted); it is also safe to wire into a future cron.
export async function sweepGhostedLeads(cutoffHours: number = DEFAULT_GHOST_HOURS): Promise<{ refunded: number; leadIds: string[] }> {
  const ids = await findGhostedLeadIds(cutoffHours);
  const refunded: string[] = [];
  for (const id of ids) {
    const ok = await db.transaction((tx) => refundLeadTx(tx, id, "ghosted"));
    if (ok) refunded.push(id);
  }
  return { refunded: refunded.length, leadIds: refunded };
}
