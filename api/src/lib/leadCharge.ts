import { eq, sql } from "drizzle-orm";
import { db, type Tx } from "../db/index.js";
import { leads } from "../db/schema.js";
import { applyWalletDelta } from "./wallet.js";

type Log = (msg: string) => void;

// Charge-on-response (A2): debit a lead's frozen price to the pro when the customer
// first responds. Self-locking + idempotent via chargedAt. Skips leads that aren't
// unlocked, are already charged, or were refunded/voided. priceMinor is 0 while
// payments are off, so this is a genuine no-op then. MUST run inside a transaction.
export async function chargeLeadOnResponseTx(tx: Tx, leadId: string): Promise<boolean> {
  const [lead] = await tx
    .select({ id: leads.id, proId: leads.proId, status: leads.status, priceMinor: leads.priceMinor, chargedAt: leads.chargedAt, refundedAt: leads.refundedAt })
    .from(leads)
    .where(eq(leads.id, leadId))
    .for("update")
    .limit(1);
  if (!lead || lead.status !== "unlocked" || lead.chargedAt || lead.refundedAt) return false;
  if (lead.priceMinor > 0) {
    await applyWalletDelta(tx, lead.proId, -lead.priceMinor, "lead_charge", { refType: "lead", refId: lead.id, note: "Lead charge on customer response" });
  }
  await tx.update(leads).set({ chargedAt: sql`now()`, chargeMinor: lead.priceMinor }).where(eq(leads.id, leadId));
  return true;
}

// Fire-and-forget wrapper: charge AFTER the customer's action has committed, in its
// own transaction, NEVER throwing back into the request path — so a pro's
// insufficient balance (once payments are on) can't roll back or block the
// customer's accept/decline/message. On failure it logs and leaves chargedAt null
// for a later retry. (The fully-correct payments-on model reserves the price at
// unlock so the charge can't fail — see the A2 note in ROUTES.md.)
export function chargeLeadOnResponse(leadId: string, log: Log): void {
  void db.transaction((tx) => chargeLeadOnResponseTx(tx, leadId)).catch((err) => log(`deferred lead charge failed: ${String(err)}`));
}
