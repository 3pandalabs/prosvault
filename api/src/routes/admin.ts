import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { proProfiles, users } from "../db/schema.js";
import { notFound } from "../lib/errors.js";
import { presignGet } from "../lib/r2.js";

const UUID = z.string().uuid();

// Platform-admin gate. Runs after requireAuth; reads the flag from the DB (never
// from the token) so revoking admin takes effect immediately. A non-admin gets
// 404 — the admin surface doesn't exist for them.
export async function requirePlatformAdmin(req: FastifyRequest, reply: FastifyReply) {
  if (!req.userId) return reply.code(401).send({ error: "not_authenticated" });
  const [u] = await db.select({ isAdmin: users.isPlatformAdmin, deletedAt: users.deletedAt }).from(users).where(eq(users.id, req.userId)).limit(1);
  if (!u || u.deletedAt || !u.isAdmin) return reply.code(404).send({ error: "not_found", code: "NOT_FOUND" });
}

export async function adminRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const guard = [requireAuth, requirePlatformAdmin];

  // Pros awaiting (or already decided) KYC review, with a short-lived link to
  // the uploaded ID proof so a reviewer can look at it.
  app.get(
    "/admin/kyc",
    { preHandler: guard, schema: { querystring: z.object({ status: z.enum(["pending", "verified", "rejected", "unverified"]).default("pending") }) } },
    async (req) => {
      const rows = await db
        .select({
          id: proProfiles.id,
          businessName: proProfiles.businessName,
          country: proProfiles.country,
          city: proProfiles.city,
          verification: proProfiles.verification,
          idProofKey: proProfiles.idProofKey,
          verifiedAt: proProfiles.verifiedAt,
          createdAt: proProfiles.createdAt,
          userId: users.id,
          userEmail: users.email,
          userName: users.displayName,
        })
        .from(proProfiles)
        .innerJoin(users, eq(users.id, proProfiles.userId))
        .where(eq(proProfiles.verification, req.query.status))
        .orderBy(desc(proProfiles.createdAt))
        .limit(100);

      const pros = await Promise.all(
        rows.map(async (r) => ({
          id: r.id,
          businessName: r.businessName,
          country: r.country,
          city: r.city,
          verification: r.verification,
          verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
          createdAt: r.createdAt.toISOString(),
          user: { id: r.userId, email: r.userEmail, displayName: r.userName },
          idProofKey: r.idProofKey,
          idProofUrl: r.idProofKey ? await presignGet(r.idProofKey) : null,
        })),
      );
      return { pros };
    },
  );

  app.post("/admin/pros/:id/verify", { preHandler: guard, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    return decide(req.params.id, "verified");
  });

  app.post("/admin/pros/:id/reject", { preHandler: guard, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    return decide(req.params.id, "rejected");
  });
}

async function decide(proId: string, verification: "verified" | "rejected") {
  const [updated] = await db
    .update(proProfiles)
    .set({ verification, verifiedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(proProfiles.id, proId), eq(proProfiles.verification, "pending")))
    .returning({ id: proProfiles.id, verification: proProfiles.verification, verifiedAt: proProfiles.verifiedAt });
  if (!updated) throw notFound("pro");
  return { pro: { id: updated.id, verification: updated.verification, verifiedAt: updated.verifiedAt?.toISOString() ?? null } };
}
