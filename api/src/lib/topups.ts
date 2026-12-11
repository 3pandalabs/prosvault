import { eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { walletTopups } from "../db/schema.js";
import { financialYear, formatInvoiceNumber } from "../payments/gst.js";
import { applyWalletDelta } from "./wallet.js";

export type ConfirmResult =
  | { status: "credited"; invoiceNumber: string }
  | { status: "already_paid" }
  | { status: "not_found" };

// Confirm a pending top-up as PAID and credit the wallet — the single place both
// gateway webhooks funnel into, so crediting is identical and idempotent.
//
// All in one transaction: lock the topup row FOR UPDATE; bail (already_paid) if it
// isn't still pending — this is the replay guard, so a webhook delivered twice
// never double-credits. Otherwise assign the next sequential GST invoice number
// for the financial year (atomic per-FY counter), mark the row paid, and append
// the +amount wallet credit. `provider` must match the row's provider, so a
// Stripe webhook can't confirm a Razorpay top-up (or vice-versa).
export async function confirmTopupPaid(
  topupId: string,
  opts: { provider: "razorpay" | "stripe"; now?: Date },
): Promise<ConfirmResult> {
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(walletTopups).where(eq(walletTopups.id, topupId)).for("update").limit(1);
    if (!t || t.provider !== opts.provider) return { status: "not_found" };
    if (t.status !== "pending") return { status: "already_paid" };

    const fy = financialYear(now);
    const res = await tx.execute(sql`
      insert into invoice_counters (fy, seq, updated_at) values (${fy}, 1, now())
      on conflict (fy) do update set seq = invoice_counters.seq + 1, updated_at = now()
      returning seq
    `);
    const row = (res as unknown as { rows: { seq: number }[] }).rows[0];
    const invoiceNumber = formatInvoiceNumber(Number(row.seq), fy);

    await tx
      .update(walletTopups)
      .set({ status: "paid", invoiceNumber, invoiceFy: fy, paidAt: now, updatedAt: sql`now()` })
      .where(eq(walletTopups.id, topupId));

    await applyWalletDelta(tx, t.proId, t.amountMinor, "topup", {
      refType: "topup",
      refId: topupId,
      note: invoiceNumber,
    });
    return { status: "credited", invoiceNumber };
  });
}
