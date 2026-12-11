import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { proProfiles, reviews, serviceRequests } from "../db/schema.js";
import { conflict, notFound } from "../lib/errors.js";
import { proByUser } from "../lib/pros.js";

const UUID = z.string().uuid();

export async function reviewRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Customer reviews the hired pro after a matched job (one review per request).
  app.post(
    "/requests/:id/review",
    {
      preHandler: requireAuth,
      schema: {
        params: z.object({ id: UUID }),
        body: z.object({ stars: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).optional() }),
      },
    },
    async (req, reply) => {
      const result = await db.transaction(async (tx) => {
        const [r] = await tx.select().from(serviceRequests).where(eq(serviceRequests.id, req.params.id)).for("update").limit(1);
        if (!r || r.customerId !== req.userId) throw notFound("request");
        if (r.status !== "matched" || !r.hiredProId) throw conflict("no_hired_pro");

        const [existing] = await tx.select({ id: reviews.id }).from(reviews).where(eq(reviews.requestId, r.id)).limit(1);
        if (existing) throw conflict("already_reviewed");

        const [review] = await tx
          .insert(reviews)
          .values({ requestId: r.id, proId: r.hiredProId, customerId: req.userId!, stars: req.body.stars, comment: req.body.comment ?? null })
          .returning();
        await tx.update(serviceRequests).set({ status: "closed", updatedAt: sql`now()` }).where(eq(serviceRequests.id, r.id));

        // Recompute the pro's denormalised reputation from the review rows.
        const [agg] = await tx
          .select({ avg: sql<number>`coalesce(avg(${reviews.stars}), 0)`, count: sql<number>`count(*)` })
          .from(reviews)
          .where(eq(reviews.proId, r.hiredProId));
        await tx
          .update(proProfiles)
          .set({ ratingAvg: Number(agg.avg), ratingCount: Number(agg.count), jobsCompleted: sql`${proProfiles.jobsCompleted} + 1`, updatedAt: sql`now()` })
          .where(eq(proProfiles.id, r.hiredProId));
        return review;
      });
      return reply.code(201).send({
        review: { id: result.id, stars: result.stars, comment: result.comment, createdAt: result.createdAt.toISOString() },
      });
    },
  );

  // The hired pro posts (or edits) a single public reply to a review.
  app.post(
    "/reviews/:id/reply",
    { preHandler: requireAuth, schema: { params: z.object({ id: UUID }), body: z.object({ reply: z.string().trim().min(1).max(1000) }) } },
    async (req) => {
      const pro = await proByUser(req.userId!);
      if (!pro) throw notFound("pro_profile");
      const [r] = await db
        .update(reviews)
        .set({ proReply: req.body.reply })
        .where(and(eq(reviews.id, req.params.id), eq(reviews.proId, pro.id)))
        .returning();
      if (!r) throw notFound("review");
      return { review: { id: r.id, proReply: r.proReply } };
    },
  );
}
