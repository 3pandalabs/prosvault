import { and, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { autoQuoteRules, categories, proCategories, proProfiles, reviews, savedPros, users } from "../db/schema.js";
import { assertEmailVerified } from "../lib/emailVerification.js";
import { conflict, invalid, notFound } from "../lib/errors.js";
import { isValidUsHandle, normalizeHandle, PAY_RAILS, type UsRail } from "../lib/paymentRail.js";
import { type CategoryRef, proByUser, proOwnerView, proPublicView } from "../lib/pros.js";
import { settleReferralsForNewPro } from "../lib/referral.js";
import { UPI_VPA_RE } from "../lib/upi.js";

const UUID = z.string().uuid();

const payoutSchema = z.object({
  payUpiVpa: z.string().trim().max(256).optional(),
  payRail: z.enum(PAY_RAILS).optional(),
  payHandle: z.string().trim().max(256).optional(),
});

// Validate the payout a pro set for their country. IN uses UPI; US uses a chosen
// P2P rail + handle. Returns the normalized columns to persist (only the ones
// provided). Throws VALIDATION on a bad handle.
function validatePayout(country: "IN" | "US", b: z.infer<typeof payoutSchema>) {
  const set: { payUpiVpa?: string | null; payRail?: UsRail | null; payHandle?: string | null } = {};
  if (country === "IN") {
    if (b.payUpiVpa !== undefined) {
      const vpa = b.payUpiVpa.trim();
      if (vpa && !UPI_VPA_RE.test(vpa)) throw invalid("invalid_upi_vpa");
      set.payUpiVpa = vpa || null;
    }
  } else {
    if (b.payRail !== undefined || b.payHandle !== undefined) {
      if (!b.payRail || !b.payHandle) throw invalid("pay_rail_and_handle_required");
      if (!isValidUsHandle(b.payRail, b.payHandle)) throw invalid("invalid_pay_handle");
      set.payRail = b.payRail;
      set.payHandle = normalizeHandle(b.payHandle);
    }
  }
  return set;
}

async function resolveCategories(ids: string[]): Promise<CategoryRef[]> {
  const unique = [...new Set(ids)];
  const rows = await db
    .select({ id: categories.id, slug: categories.slug, name: categories.name })
    .from(categories)
    .where(and(inArray(categories.id, unique), eq(categories.active, true)));
  if (rows.length !== unique.length) throw invalid("unknown_category");
  return rows;
}

async function categoriesOfPro(proId: string): Promise<CategoryRef[]> {
  return db
    .select({ id: categories.id, slug: categories.slug, name: categories.name })
    .from(proCategories)
    .innerJoin(categories, eq(categories.id, proCategories.categoryId))
    .where(eq(proCategories.proId, proId));
}

export async function proRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Create the caller's pro profile (one per user). Country inherited from the user.
  app.post(
    "/pros",
    {
      preHandler: requireAuth,
      schema: {
        body: z
          .object({
            businessName: z.string().trim().min(2).max(120),
            bio: z.string().trim().max(2000).optional(),
            city: z.string().trim().min(1).max(120),
            serviceAreas: z.array(z.string().trim().min(1).max(40)).max(50).default([]),
            categoryIds: z.array(UUID).min(1).max(20),
            baseLat: z.number().min(-90).max(90).optional(),
            baseLng: z.number().min(-180).max(180).optional(),
            serviceRadiusKm: z.number().int().min(1).max(500).optional(),
          })
          .merge(payoutSchema),
      },
    },
    async (req, reply) => {
      await assertEmailVerified(req.userId!);
      if (await proByUser(req.userId!)) throw conflict("pro_profile_exists");
      const [u] = await db.select({ country: users.country }).from(users).where(eq(users.id, req.userId!)).limit(1);
      if (!u) throw notFound("account");
      const cats = await resolveCategories(req.body.categoryIds);
      const payout = validatePayout(u.country, req.body);

      const pro = await db.transaction(async (tx) => {
        const [p] = await tx
          .insert(proProfiles)
          .values({
            userId: req.userId!,
            country: u.country,
            businessName: req.body.businessName,
            bio: req.body.bio ?? "",
            city: req.body.city,
            serviceAreas: req.body.serviceAreas,
            baseLat: req.body.baseLat ?? null,
            baseLng: req.body.baseLng ?? null,
            serviceRadiusKm: req.body.serviceRadiusKm ?? null,
            ...payout,
          })
          .returning();
        await tx.insert(proCategories).values(cats.map((c) => ({ proId: p.id, categoryId: c.id })));
        // E3: a new pro is the referral-qualifying event — settle both legs here,
        // in the same tx, so a referral reward and the profile commit atomically.
        await settleReferralsForNewPro(tx, req.userId!, p.id, p.country, (m) => req.log.info({ proId: p.id }, m));
        return p;
      });
      return reply.code(201).send({ pro: proOwnerView(pro, cats) });
    },
  );

  app.get("/pros/me", { preHandler: requireAuth }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    return { pro: proOwnerView(pro, await categoriesOfPro(pro.id)) };
  });

  app.patch(
    "/pros/me",
    {
      preHandler: requireAuth,
      schema: {
        body: z
          .object({
            businessName: z.string().trim().min(2).max(120).optional(),
            bio: z.string().trim().max(2000).optional(),
            city: z.string().trim().min(1).max(120).optional(),
            serviceAreas: z.array(z.string().trim().min(1).max(40)).max(50).optional(),
            categoryIds: z.array(UUID).min(1).max(20).optional(),
            status: z.enum(["active", "paused"]).optional(),
            baseLat: z.number().min(-90).max(90).nullable().optional(),
            baseLng: z.number().min(-180).max(180).nullable().optional(),
            serviceRadiusKm: z.number().int().min(1).max(500).nullable().optional(),
          })
          .merge(payoutSchema),
      },
    },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      const b = req.body;
      const cats = b.categoryIds ? await resolveCategories(b.categoryIds) : null;
      const payout = validatePayout(pro.country, b);

      const set: Partial<typeof proProfiles.$inferInsert> = { ...payout, updatedAt: sql`now()` as unknown as Date };
      if (b.businessName !== undefined) set.businessName = b.businessName;
      if (b.bio !== undefined) set.bio = b.bio;
      if (b.city !== undefined) set.city = b.city;
      if (b.serviceAreas !== undefined) set.serviceAreas = b.serviceAreas;
      if (b.status !== undefined) set.status = b.status;
      if (b.baseLat !== undefined) set.baseLat = b.baseLat;
      if (b.baseLng !== undefined) set.baseLng = b.baseLng;
      if (b.serviceRadiusKm !== undefined) set.serviceRadiusKm = b.serviceRadiusKm;

      const updated = await db.transaction(async (tx) => {
        const [p] = await tx.update(proProfiles).set(set).where(eq(proProfiles.id, pro.id)).returning();
        if (cats) {
          await tx.delete(proCategories).where(eq(proCategories.proId, pro.id));
          await tx.insert(proCategories).values(cats.map((c) => ({ proId: pro.id, categoryId: c.id })));
        }
        return p;
      });
      return { pro: proOwnerView(updated, cats ?? (await categoriesOfPro(pro.id))) };
    },
  );

  // Submit (or resubmit) for KYC verification. `idProofKey` must be a kyc-purpose
  // R2 key the caller owns (kyc/<userId>/...), uploaded via /uploads/presign.
  // Flips the badge to `pending` for a platform admin to review.
  app.post(
    "/pros/me/kyc",
    { preHandler: requireAuth, schema: { body: z.object({ idProofKey: z.string().trim().min(1).max(300) }) } },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      if (!req.body.idProofKey.startsWith(`kyc/${req.userId}/`)) throw invalid("invalid_id_proof_key");
      if (pro.verification === "verified") throw conflict("already_verified");
      const [updated] = await db
        .update(proProfiles)
        .set({ verification: "pending", idProofKey: req.body.idProofKey, verifiedAt: null, updatedAt: sql`now()` })
        .where(eq(proProfiles.id, pro.id))
        .returning();
      return { pro: proOwnerView(updated, await categoriesOfPro(pro.id)) };
    },
  );

  // B2: read the caller-pro's auto-quote rule (null if none set).
  app.get("/pros/me/auto-quote", { preHandler: requireAuth }, async (req) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    const [rule] = await db.select().from(autoQuoteRules).where(eq(autoQuoteRules.proId, pro.id)).limit(1);
    return { rule: rule ? autoQuoteView(rule) : null };
  });

  // B2: create/update the caller-pro's auto-quote rule (upsert, one per pro).
  // categoryIds (if given) must be a subset of the pro's own categories; empty = all.
  app.put(
    "/pros/me/auto-quote",
    {
      preHandler: requireAuth,
      schema: {
        body: z.object({
          enabled: z.boolean().default(true),
          priceMinMinor: z.number().int().min(0).max(1_000_000_000),
          priceMaxMinor: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
          message: z.string().trim().max(2000).optional(),
          categoryIds: z.array(UUID).max(20).default([]),
        }),
      },
    },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      const b = req.body;
      const priceMaxMinor = b.priceMaxMinor ?? null;
      if (priceMaxMinor !== null && priceMaxMinor < b.priceMinMinor) throw invalid("price_max_below_min");
      if (b.categoryIds.length) {
        const own = new Set((await categoriesOfPro(pro.id)).map((c) => c.id));
        if (b.categoryIds.some((id) => !own.has(id))) throw invalid("category_not_offered");
      }
      const values = {
        proId: pro.id,
        enabled: b.enabled,
        priceMinMinor: b.priceMinMinor,
        priceMaxMinor,
        message: b.message ?? "",
        categoryIds: [...new Set(b.categoryIds)],
        updatedAt: sql`now()` as unknown as Date,
      };
      const [rule] = await db
        .insert(autoQuoteRules)
        .values(values)
        .onConflictDoUpdate({
          target: autoQuoteRules.proId,
          set: { enabled: values.enabled, priceMinMinor: values.priceMinMinor, priceMaxMinor, message: values.message, categoryIds: values.categoryIds, updatedAt: values.updatedAt },
        })
        .returning();
      return { rule: autoQuoteView(rule) };
    },
  );

  // B2: remove the caller-pro's auto-quote rule entirely.
  app.delete("/pros/me/auto-quote", { preHandler: requireAuth }, async (req, reply) => {
    const pro = await proByUser(req.userId!);
    if (!pro) throw notFound("pro_profile");
    await db.delete(autoQuoteRules).where(eq(autoQuoteRules.proId, pro.id));
    return reply.code(204).send();
  });

  // Public browse. Filter by country (required), category slug, city, free text.
  app.get(
    "/pros",
    {
      schema: {
        querystring: z.object({
          country: z.enum(["IN", "US"]),
          category: z.string().max(64).optional(),
          city: z.string().max(120).optional(),
          q: z.string().max(120).optional(),
          verifiedOnly: z.coerce.boolean().optional(),
          limit: z.coerce.number().int().min(1).max(50).default(20),
          offset: z.coerce.number().int().min(0).default(0),
        }),
      },
    },
    async (req) => {
      const { country, category, city, q, verifiedOnly, limit, offset } = req.query;
      const conds = [eq(proProfiles.country, country), eq(proProfiles.status, "active")];
      if (city) conds.push(ilike(proProfiles.city, city));
      if (q) conds.push(ilike(proProfiles.businessName, `%${q}%`));
      if (verifiedOnly) conds.push(eq(proProfiles.verification, "verified"));
      if (category) {
        conds.push(
          sql`exists (select 1 from ${proCategories} pc join ${categories} c on c.id = pc.category_id
                      where pc.pro_id = ${proProfiles.id} and c.slug = ${category})`,
        );
      }
      const rows = await db
        .select()
        .from(proProfiles)
        .where(and(...conds))
        .orderBy(sql`(${proProfiles.verification} = 'verified') desc`, desc(proProfiles.ratingAvg), desc(proProfiles.jobsCompleted))
        .limit(limit)
        .offset(offset);
      const catMap = await categoriesByProIds(rows.map((r) => r.id));
      return { pros: rows.map((p) => proPublicView(p, catMap.get(p.id) ?? [])) };
    },
  );

  // Lightweight listing for the web sitemap: every active pro's id + last-updated.
  // Public, no auth, no PII — just what sitemap.ts needs to enumerate public
  // profiles (/pros/<id>). Static path, declared before /pros/:id so it matches.
  app.get("/pros/sitemap", async () => {
    const rows = await db
      .select({ id: proProfiles.id, updatedAt: proProfiles.updatedAt })
      .from(proProfiles)
      .where(eq(proProfiles.status, "active"))
      .orderBy(desc(proProfiles.updatedAt))
      .limit(5000);
    return { pros: rows.map((r) => ({ id: r.id, updatedAt: r.updatedAt.toISOString() })) };
  });

  // Public profile + recent reviews.
  app.get("/pros/:id", { schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [pro] = await db.select().from(proProfiles).where(eq(proProfiles.id, req.params.id)).limit(1);
    if (!pro) throw notFound("pro");
    const recent = await db
      .select({ id: reviews.id, stars: reviews.stars, comment: reviews.comment, proReply: reviews.proReply, createdAt: reviews.createdAt })
      .from(reviews)
      .where(eq(reviews.proId, pro.id))
      .orderBy(desc(reviews.createdAt))
      .limit(20);
    return {
      pro: proPublicView(pro, await categoriesOfPro(pro.id)),
      reviews: recent.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    };
  });

  // A3: toggle saving/shortlisting a pro. Any logged-in user. Returns the new state.
  app.post("/pros/:id/save", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [pro] = await db.select({ id: proProfiles.id }).from(proProfiles).where(eq(proProfiles.id, req.params.id)).limit(1);
    if (!pro) throw notFound("pro");
    const saved = await db.transaction(async (tx) => {
      const removed = await tx
        .delete(savedPros)
        .where(and(eq(savedPros.userId, req.userId!), eq(savedPros.proId, pro.id)))
        .returning({ userId: savedPros.userId });
      if (removed.length) return false; // was saved → unsaved now
      await tx.insert(savedPros).values({ userId: req.userId!, proId: pro.id }).onConflictDoNothing();
      return true;
    });
    return { saved };
  });

  // A3: the caller's saved pros (public view), newest-saved first.
  app.get("/me/saved-pros", { preHandler: requireAuth }, async (req) => {
    const rows = await db
      .select({ pro: proProfiles })
      .from(savedPros)
      .innerJoin(proProfiles, eq(proProfiles.id, savedPros.proId))
      .where(eq(savedPros.userId, req.userId!))
      .orderBy(desc(savedPros.createdAt))
      .limit(200);
    const catMap = await categoriesByProIds(rows.map((r) => r.pro.id));
    return { pros: rows.map((r) => proPublicView(r.pro, catMap.get(r.pro.id) ?? [])) };
  });
}

type AutoQuoteRow = typeof autoQuoteRules.$inferSelect;
function autoQuoteView(r: AutoQuoteRow) {
  return {
    enabled: r.enabled,
    priceMinMinor: r.priceMinMinor,
    priceMaxMinor: r.priceMaxMinor,
    message: r.message,
    categoryIds: r.categoryIds,
    updatedAt: r.updatedAt.toISOString(),
  };
}

// Batch-load each pro's categories for a browse page.
async function categoriesByProIds(proIds: string[]): Promise<Map<string, CategoryRef[]>> {
  const map = new Map<string, CategoryRef[]>();
  if (proIds.length === 0) return map;
  const rows = await db
    .select({ proId: proCategories.proId, id: categories.id, slug: categories.slug, name: categories.name })
    .from(proCategories)
    .innerJoin(categories, eq(categories.id, proCategories.categoryId))
    .where(inArray(proCategories.proId, proIds));
  for (const r of rows) {
    const list = map.get(r.proId) ?? [];
    list.push({ id: r.id, slug: r.slug, name: r.name });
    map.set(r.proId, list);
  }
  return map;
}
