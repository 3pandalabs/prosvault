import { desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { referrals, users } from "../db/schema.js";
import { env } from "../env.js";
import { proByUser } from "../lib/pros.js";
import { ensureReferralCode, settleOwedReferrerLegs } from "../lib/referral.js";

// E3: the caller's invite code, share link, reward sizing and a list of the people
// they've invited (with each one's status + what the inviter earned from it).
export async function referralRoutes(fastify: FastifyInstance) {
  fastify.get("/me/referral", { preHandler: requireAuth }, async (req) => {
    const code = await ensureReferralCode(req.userId!);
    if (env.PAYMENTS_ENABLED) {
      const pro = await proByUser(req.userId!);
      if (pro) {
        await db
          .transaction((tx) => settleOwedReferrerLegs(tx, req.userId!, pro.id, (m) => req.log.info({ proId: pro.id }, m)))
          .catch((err) => req.log.warn({ err }, "settle owed referrals failed"));
      }
    }
    const rows = await db
      .select({
        id: referrals.id,
        status: referrals.status,
        referredName: users.displayName,
        referrerRewardMinor: referrals.referrerRewardMinor,
        referrerPaidAt: referrals.referrerPaidAt,
        qualifiedAt: referrals.qualifiedAt,
        createdAt: referrals.createdAt,
      })
      .from(referrals)
      .innerJoin(users, eq(users.id, referrals.referredId))
      .where(eq(referrals.referrerId, req.userId!))
      .orderBy(desc(referrals.createdAt))
      .limit(200);

    const invited = rows.length;
    const qualified = rows.filter((r) => r.status === "qualified").length;
    const earnedMinor = rows.reduce((s, r) => s + (r.referrerPaidAt ? r.referrerRewardMinor : 0), 0);

    return {
      code,
      link: `${env.WEB_ORIGIN}/signup?ref=${encodeURIComponent(code)}`,
      paymentsEnabled: env.PAYMENTS_ENABLED,
      // How many free leads each side earns (for display; sized per-region on credit).
      // Zero while payments are off: no rewards are granted then.
      rewardLeads: env.PAYMENTS_ENABLED
        ? { referrer: env.REFERRAL_REFERRER_BONUS_LEADS, referred: env.REFERRAL_REFERRED_BONUS_LEADS }
        : { referrer: 0, referred: 0 },
      stats: { invited, qualified, earnedMinor },
      referrals: rows.map((r) => ({
        id: r.id,
        name: r.referredName,
        status: r.status,
        earnedMinor: r.referrerPaidAt ? r.referrerRewardMinor : 0,
        qualifiedAt: r.qualifiedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  });
}
