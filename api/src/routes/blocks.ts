import { and, desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { bookings, conversations, leads, proProfiles, savedPros, serviceRequests, userBlocks, users } from "../db/schema.js";
import { invalid, notFound } from "../lib/errors.js";
import { proByUser } from "../lib/pros.js";
import { registerRateLimit } from "../plugins/rateLimit.js";

const UUID = z.string().uuid();
const HOUR = 60 * 60_000;

const targetSchema = z
  .object({ proId: UUID.optional(), requestId: UUID.optional(), conversationId: UUID.optional(), bookingId: UUID.optional() })
  .refine((b) => Object.values(b).filter(Boolean).length === 1, { message: "exactly_one_target_required" });

// Users never see each other's user ids, so a block names the thing the caller
// knows the person by. Anything outside the caller's reach is a 404.
async function resolveTarget(me: string, t: z.infer<typeof targetSchema>): Promise<{ userId: string; label: string }> {
  if (t.proId) {
    const [p] = await db
      .select({ userId: proProfiles.userId, name: proProfiles.businessName, deletedAt: users.deletedAt })
      .from(proProfiles)
      .innerJoin(users, eq(users.id, proProfiles.userId))
      .where(eq(proProfiles.id, t.proId))
      .limit(1);
    if (!p || p.deletedAt) throw notFound("pro");
    return { userId: p.userId, label: p.name };
  }
  if (t.requestId) {
    const pro = await proByUser(me);
    if (!pro) throw notFound("request");
    const [r] = await db
      .select({ userId: serviceRequests.customerId, title: serviceRequests.title })
      .from(leads)
      .innerJoin(serviceRequests, eq(serviceRequests.id, leads.requestId))
      .where(and(eq(leads.requestId, t.requestId), eq(leads.proId, pro.id)))
      .limit(1);
    if (!r) throw notFound("request");
    // The job title, not the name: the lead may still be locked.
    return { userId: r.userId, label: `Customer: ${r.title}` };
  }
  if (t.conversationId) {
    const [c] = await db
      .select({ customerId: conversations.customerId, proUserId: conversations.proUserId, customerName: users.displayName, businessName: proProfiles.businessName })
      .from(conversations)
      .innerJoin(users, eq(users.id, conversations.customerId))
      .innerJoin(proProfiles, eq(proProfiles.id, conversations.proId))
      .where(eq(conversations.id, t.conversationId))
      .limit(1);
    if (c?.customerId === me) return { userId: c.proUserId, label: c.businessName };
    if (c?.proUserId === me) return { userId: c.customerId, label: c.customerName };
    throw notFound("conversation");
  }
  const [b] = await db
    .select({ customerId: bookings.customerId, proUserId: proProfiles.userId, customerName: users.displayName, businessName: proProfiles.businessName })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.customerId))
    .innerJoin(proProfiles, eq(proProfiles.id, bookings.proId))
    .where(eq(bookings.id, t.bookingId!))
    .limit(1);
  if (b?.customerId === me) return { userId: b.proUserId, label: b.businessName };
  if (b?.proUserId === me) return { userId: b.customerId, label: b.customerName };
  throw notFound("booking");
}

type BlockRow = typeof userBlocks.$inferSelect;
const blockView = (b: BlockRow) => ({ id: b.id, label: b.label, createdAt: b.createdAt.toISOString() });

export async function blockRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.post(
    "/blocks",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 60, timeWindow: HOUR, keyGenerator: (req) => `user:${req.userId}` } },
      schema: { body: targetSchema },
    },
    async (req, reply) => {
      const me = req.userId!;
      const target = await resolveTarget(me, req.body);
      if (target.userId === me) throw invalid("cannot_block_self");
      const row = await db.transaction(async (tx) => {
        await tx.insert(userBlocks).values({ blockerId: me, blockedId: target.userId, label: target.label }).onConflictDoNothing();
        // A blocked pro shouldn't linger in the caller's shortlist.
        const [p] = await tx.select({ id: proProfiles.id }).from(proProfiles).where(eq(proProfiles.userId, target.userId)).limit(1);
        if (p) await tx.delete(savedPros).where(and(eq(savedPros.userId, me), eq(savedPros.proId, p.id)));
        const [b] = await tx
          .select()
          .from(userBlocks)
          .where(and(eq(userBlocks.blockerId, me), eq(userBlocks.blockedId, target.userId)))
          .limit(1);
        return b;
      });
      return reply.code(201).send({ block: blockView(row) });
    },
  );

  app.get("/blocks", { preHandler: requireAuth }, async (req) => {
    const rows = await db.select().from(userBlocks).where(eq(userBlocks.blockerId, req.userId!)).orderBy(desc(userBlocks.createdAt)).limit(500);
    return { blocks: rows.map(blockView) };
  });

  app.delete("/blocks/:id", { preHandler: requireAuth, schema: { params: z.object({ id: UUID }) } }, async (req, reply) => {
    const gone = await db
      .delete(userBlocks)
      .where(and(eq(userBlocks.id, req.params.id), eq(userBlocks.blockerId, req.userId!)))
      .returning({ id: userBlocks.id });
    if (!gone.length) throw notFound("block");
    return reply.code(204).send();
  });
}
