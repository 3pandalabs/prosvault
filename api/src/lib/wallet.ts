import { eq, sql } from "drizzle-orm";
import type { Tx } from "../db/index.js";
import { proProfiles, walletEntries } from "../db/schema.js";
import { DomainError } from "./errors.js";

export type WalletKind = (typeof import("../db/schema.js").WALLET_ENTRY_KINDS)[number];

// Apply a signed delta to a pro's prepaid credit wallet, append-only. MUST run
// inside a transaction: it locks the pro row (FOR UPDATE) so concurrent unlocks
// can't both spend the same balance, writes one wallet_entries row carrying the
// resulting balance, and updates the denormalised balance — all atomically.
// A debit that would overdraw throws INSUFFICIENT_CREDITS (402) and nothing moves.
export async function applyWalletDelta(
  tx: Tx,
  proId: string,
  deltaMinor: number,
  kind: WalletKind,
  ref: { refType?: string; refId?: string; note?: string } = {},
): Promise<number> {
  const [pro] = await tx
    .select({ balance: proProfiles.walletBalanceMinor })
    .from(proProfiles)
    .where(eq(proProfiles.id, proId))
    .for("update")
    .limit(1);
  if (!pro) throw new DomainError("NOT_FOUND", "pro_not_found");

  const next = pro.balance + deltaMinor;
  if (next < 0) {
    throw new DomainError("INSUFFICIENT_CREDITS", "insufficient_credits", {
      balanceMinor: pro.balance,
      requiredMinor: -deltaMinor,
    });
  }

  await tx.insert(walletEntries).values({
    proId,
    kind,
    amountMinor: deltaMinor,
    balanceAfterMinor: next,
    refType: ref.refType ?? null,
    refId: ref.refId ?? null,
    note: ref.note ?? null,
  });
  await tx.update(proProfiles).set({ walletBalanceMinor: next, updatedAt: sql`now()` }).where(eq(proProfiles.id, proId));
  return next;
}
