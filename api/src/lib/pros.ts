import { and, eq, isNull, sql } from "drizzle-orm";
import { db, type Tx } from "../db/index.js";
import { proProfiles, reviews } from "../db/schema.js";

type ProRow = typeof proProfiles.$inferSelect;
export type CategoryRef = { id: string; slug: string; name: string };

// A pro's quote counts as "fast" if sent within this many hours of unlocking the
// lead (C1 response-time SLA). Used by the quote-create path to bump counters.
export const RESPONSE_SLA_HOURS = 24;

// "Top Pro" tier, derived (not stored) from denormalized reputation: highly rated
// with enough reviews AND a proven fast-response record over enough leads.
export function proTier(p: Pick<ProRow, "ratingAvg" | "ratingCount" | "respondedLeadsCount" | "fastResponseCount">): "top" | null {
  const responded = p.respondedLeadsCount;
  const fastRatio = responded > 0 ? p.fastResponseCount / responded : 0;
  return p.ratingAvg >= 4.8 && p.ratingCount >= 5 && responded >= 5 && fastRatio >= 0.8 ? "top" : null;
}

export async function proByUser(userId: string): Promise<ProRow | null> {
  const [p] = await db.select().from(proProfiles).where(eq(proProfiles.userId, userId)).limit(1);
  return p ?? null;
}

/** Recompute a pro's denormalised rating from its visible review rows. */
export async function recomputeRating(tx: Tx, proId: string): Promise<void> {
  const [agg] = await tx
    .select({ avg: sql<number>`coalesce(avg(${reviews.stars}), 0)`, count: sql<number>`count(*)` })
    .from(reviews)
    .where(and(eq(reviews.proId, proId), isNull(reviews.hiddenAt)));
  await tx
    .update(proProfiles)
    .set({ ratingAvg: Number(agg.avg), ratingCount: Number(agg.count), updatedAt: sql`now()` })
    .where(eq(proProfiles.id, proId));
}

/** Public card/profile: no wallet, no contact details. */
export function proPublicView(p: ProRow, categories: CategoryRef[]) {
  return {
    id: p.id,
    businessName: p.businessName,
    bio: p.bio,
    country: p.country,
    city: p.city,
    serviceAreas: p.serviceAreas,
    status: p.status,
    verified: p.verification === "verified",
    rating: { avg: Math.round(p.ratingAvg * 10) / 10, count: p.ratingCount },
    jobsCompleted: p.jobsCompleted,
    tier: proTier(p),
    responseTime: { fast: p.fastResponseCount, responded: p.respondedLeadsCount },
    photoKeys: p.photoKeys,
    categories,
  };
}

/** Owner view: adds wallet + verification status (the pro's own data). */
export function proOwnerView(p: ProRow, categories: CategoryRef[]) {
  return {
    ...proPublicView(p, categories),
    verification: p.verification,
    // Always null: ProsVault no longer collects or shows payment details. The keys
    // stay for app builds that still read them; never return the old column values.
    payUpiVpa: null,
    payRail: null,
    payHandle: null,
    walletBalanceMinor: p.walletBalanceMinor,
    serviceRadiusKm: p.serviceRadiusKm,
    baseLat: p.baseLat,
    baseLng: p.baseLng,
  };
}
