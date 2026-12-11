import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { proProfiles } from "../db/schema.js";

type ProRow = typeof proProfiles.$inferSelect;
export type CategoryRef = { id: string; slug: string; name: string };

export async function proByUser(userId: string): Promise<ProRow | null> {
  const [p] = await db.select().from(proProfiles).where(eq(proProfiles.userId, userId)).limit(1);
  return p ?? null;
}

/** Public card/profile: no payout handles, no wallet. */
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
    photoKeys: p.photoKeys,
    categories,
  };
}

/** Owner view: adds payout + wallet + verification status (the pro's own data). */
export function proOwnerView(p: ProRow, categories: CategoryRef[]) {
  return {
    ...proPublicView(p, categories),
    verification: p.verification,
    payUpiVpa: p.payUpiVpa,
    payRail: p.payRail,
    payHandle: p.payHandle,
    walletBalanceMinor: p.walletBalanceMinor,
    serviceRadiusKm: p.serviceRadiusKm,
    baseLat: p.baseLat,
    baseLng: p.baseLng,
  };
}
