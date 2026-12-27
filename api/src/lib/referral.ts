import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, type Tx } from "../db/index.js";
import { proProfiles, referrals, users } from "../db/schema.js";
import { env } from "../env.js";
import { regionFor } from "./region.js";
import { applyWalletDelta } from "./wallet.js";

export type Log = (msg: string) => void;

// Unambiguous uppercase alphabet (no 0/O/1/I) for human-shareable invite codes.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LEN = 8;

export function generateReferralCode(): string {
  const bytes = randomBytes(CODE_LEN);
  let out = "";
  for (let i = 0; i < CODE_LEN; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

// Return the user's own invite code, minting + persisting one lazily if absent
// (so pre-E3 accounts get a code the first time they open the refer page). Retries
// on the (rare) unique collision and tolerates a concurrent mint.
export async function ensureReferralCode(userId: string): Promise<string> {
  const [u] = await db.select({ code: users.referralCode }).from(users).where(eq(users.id, userId)).limit(1);
  if (u?.code) return u.code;
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateReferralCode();
    const res = await db
      .update(users)
      .set({ referralCode: code })
      .where(and(eq(users.id, userId), isNull(users.referralCode)))
      .returning({ code: users.referralCode })
      .catch(() => [] as { code: string | null }[]); // unique collision -> retry
    if (res.length && res[0].code) return res[0].code;
    const [again] = await db.select({ code: users.referralCode }).from(users).where(eq(users.id, userId)).limit(1);
    if (again?.code) return again.code; // a concurrent request minted it first
  }
  throw new Error("could not mint referral code");
}

// Record that `referredId` signed up via `code`. Best-effort and self-contained:
// resolves the code to a referrer, and (if valid and not self) inserts a pending
// referral + stamps users.referred_by. Idempotent via the one-row-per-referred
// unique index. Never throws into the signup path (the caller should .catch).
export async function applyReferralAtSignup(referredId: string, code: string): Promise<boolean> {
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) return false;
  const [referrer] = await db.select({ id: users.id }).from(users).where(eq(users.referralCode, trimmed)).limit(1);
  if (!referrer || referrer.id === referredId) return false;
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(referrals)
      .values({ referrerId: referrer.id, referredId, code: trimmed })
      .onConflictDoNothing({ target: referrals.referredId })
      .returning({ id: referrals.id });
    if (!inserted.length) return false;
    await tx.update(users).set({ referredBy: referrer.id }).where(eq(users.id, referredId));
    return true;
  });
}

async function proIdForUser(tx: Tx, userId: string): Promise<string | null> {
  const [p] = await tx.select({ id: proProfiles.id }).from(proProfiles).where(eq(proProfiles.userId, userId)).limit(1);
  return p?.id ?? null;
}

// Credit the referrer's invite bonus into their pro wallet, once. No-op (but marks
// the leg settled) when the reward is 0; when the referrer has no pro wallet yet the
// payout is left pending — settleReferralsForNewPro re-runs it when they create one.
async function payReferrer(tx: Tx, referralId: string, referrerId: string, rewardMinor: number, knownProId: string | null): Promise<void> {
  if (rewardMinor <= 0) {
    await tx.update(referrals).set({ referrerPaidAt: sql`now()` }).where(and(eq(referrals.id, referralId), isNull(referrals.referrerPaidAt)));
    return;
  }
  const proId = knownProId ?? (await proIdForUser(tx, referrerId));
  if (!proId) return; // deferred: referrer isn't a pro yet
  await applyWalletDelta(tx, proId, rewardMinor, "bonus", { refType: "referral", refId: referralId, note: "Referral invite bonus" });
  await tx.update(referrals).set({ referrerPaidAt: sql`now()` }).where(eq(referrals.id, referralId));
}

// Called inside the pro-profile-creation transaction. Settles referrals in both
// directions for this freshly-created pro (proId, country):
//   1. As the INVITED user: a pending referral qualifies now — snapshot the reward
//      amounts, credit this pro their welcome bonus, then pay the referrer (now if
//      they already have a pro wallet, else leave it pending).
//   2. As the INVITER: pay any already-qualified referrals whose referrer-leg was
//      deferred because the inviter had no pro wallet until this very moment.
// While PAYMENTS_ENABLED is off no lead credit is granted: an incoming referral
// still qualifies (so tracking works) with zero rewards and both legs settled, so
// nothing is owed on it later. Older legs that were already owed a non-zero reward
// are left as they are; settleOwedReferrerLegs pays them once payments are on.
// MUST run inside a db.transaction (applyWalletDelta locks the pro row).
export async function settleReferralsForNewPro(tx: Tx, userId: string, proId: string, country: string, log: Log): Promise<void> {
  // (1) This user as the invitee.
  const [incoming] = await tx
    .select()
    .from(referrals)
    .where(and(eq(referrals.referredId, userId), eq(referrals.status, "pending")))
    .for("update")
    .limit(1);
  if (incoming) {
    const referredReward = !env.PAYMENTS_ENABLED ? 0 : env.REFERRAL_REFERRED_BONUS_LEADS * regionFor(country).defaultLeadPriceMinor;
    const [ref] = await tx.select({ country: users.country }).from(users).where(eq(users.id, incoming.referrerId)).limit(1);
    const referrerReward = !env.PAYMENTS_ENABLED ? 0 : env.REFERRAL_REFERRER_BONUS_LEADS * regionFor(ref?.country).defaultLeadPriceMinor;
    await tx
      .update(referrals)
      .set({ status: "qualified", qualifiedAt: sql`now()`, referrerRewardMinor: referrerReward, referredRewardMinor: referredReward })
      .where(eq(referrals.id, incoming.id));
    if (referredReward > 0) {
      await applyWalletDelta(tx, proId, referredReward, "bonus", { refType: "referral", refId: incoming.id, note: "Referral welcome bonus" });
    }
    await tx.update(referrals).set({ referredPaidAt: sql`now()` }).where(eq(referrals.id, incoming.id));
    await payReferrer(tx, incoming.id, incoming.referrerId, referrerReward, null);
    log(`referral ${incoming.id} qualified (referred +${referredReward}, referrer +${referrerReward})`);
  }

  // (2) This user as the inviter: settle any deferred referrer legs now that they have a wallet.
  await settleOwedReferrerLegs(tx, userId, proId, log);
}

// Pay the inviter's qualified-but-unpaid referrals. No-op while payments are off.
// Runs at pro creation, and lazily from GET /me/referral so an inviter who became a
// pro while payments were off still collects older owed rewards once they are on.
// MUST run inside a db.transaction.
export async function settleOwedReferrerLegs(tx: Tx, userId: string, proId: string, log: Log): Promise<void> {
  if (!env.PAYMENTS_ENABLED) return;
  const owed = await tx
    .select({ id: referrals.id, reward: referrals.referrerRewardMinor })
    .from(referrals)
    .where(and(eq(referrals.referrerId, userId), eq(referrals.status, "qualified"), isNull(referrals.referrerPaidAt)))
    .for("update");
  for (const r of owed) {
    await payReferrer(tx, r.id, userId, r.reward, proId);
    log(`deferred referrer payout settled for referral ${r.id} (+${r.reward})`);
  }
}
