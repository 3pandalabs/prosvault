import { and, eq, sql } from "drizzle-orm";
import type { DbOrTx } from "../db/index.js";
import { proCategories, proProfiles } from "../db/schema.js";
import { notBlocked } from "./blocks.js";

// Match active pros to a freshly-posted request: same country, offering the
// request's category, and serving its location (same city, or the request's
// `area` is one of the pro's serviceAreas). Capped so one request can't fan out
// to an unbounded number of pros (and, later, bill them). The pro who posted the
// request — if any — is naturally excluded because a pro doesn't post to self;
// we also skip the requester's own pro profile defensively.
export const MAX_LEADS_PER_REQUEST = 15;

export async function matchProsForRequest(
  tx: DbOrTx,
  req: { country: string; categoryId: string; city: string; area: string | null; customerId: string; lat?: number | null; lng?: number | null },
): Promise<string[]> {
  const rows = await tx
    .select({ id: proProfiles.id })
    .from(proProfiles)
    .innerJoin(proCategories, eq(proCategories.proId, proProfiles.id))
    .where(
      and(
        eq(proProfiles.country, req.country as "IN" | "US"),
        eq(proProfiles.status, "active"),
        eq(proCategories.categoryId, req.categoryId),
        sql`${proProfiles.userId} <> ${req.customerId}`,
        notBlocked(proProfiles.userId, req.customerId),
        // Location: same city, OR the request's area is one of the pro's service
        // areas, OR (B4) the request falls within the pro's base-point radius.
        // The radius branch is inert unless both the request and the pro carry
        // coordinates + a radius (haversine, km; no PostGIS).
        sql`(
          lower(${proProfiles.city}) = lower(${req.city})
          or (${req.area ?? null}::text is not null and ${proProfiles.serviceAreas} ? ${req.area ?? ""})
          or (
            ${req.lat ?? null}::double precision is not null
            and ${req.lng ?? null}::double precision is not null
            and ${proProfiles.baseLat} is not null
            and ${proProfiles.baseLng} is not null
            and ${proProfiles.serviceRadiusKm} is not null
            and 6371 * 2 * asin(sqrt(
              power(sin(radians(${proProfiles.baseLat} - ${req.lat ?? 0}) / 2), 2)
              + cos(radians(${req.lat ?? 0})) * cos(radians(${proProfiles.baseLat}))
              * power(sin(radians(${proProfiles.baseLng} - ${req.lng ?? 0}) / 2), 2)
            )) <= ${proProfiles.serviceRadiusKm}
          )
        )`,
      ),
    )
    // Prefer verified, then higher-rated, so the cap keeps the strongest pros.
    .orderBy(sql`(${proProfiles.verification} = 'verified') desc`, sql`${proProfiles.ratingAvg} desc`)
    .limit(MAX_LEADS_PER_REQUEST);
  return rows.map((r) => r.id);
}
