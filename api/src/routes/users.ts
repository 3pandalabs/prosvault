import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { markUserDeleted, requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { proProfiles, pushTokens, users } from "../db/schema.js";
import { deleteAccountData } from "../lib/closeAccount.js";
import { env } from "../env.js";
import { invalid, notFound } from "../lib/errors.js";
import { isExpoPushToken } from "../lib/push.js";
import { deleteUserUploads } from "../lib/r2.js";
import { userView } from "../lib/users.js";
import { phoneSchema } from "./auth.js";

export async function userRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // The signed-in user, plus whether they have a pro side (and its id).
  app.get("/me", { preHandler: requireAuth }, async (req) => {
    const [user] = await db.select().from(users).where(eq(users.id, req.userId!)).limit(1);
    if (!user || user.deletedAt) throw notFound("account");
    const [pro] = await db.select({ id: proProfiles.id, status: proProfiles.status }).from(proProfiles).where(eq(proProfiles.userId, user.id)).limit(1);
    // paymentsEnabled lets clients hide wallet / lead-credit features while they are off.
    return { user: userView(user), pro: pro ?? null, paymentsEnabled: env.PAYMENTS_ENABLED };
  });

  app.patch(
    "/me",
    {
      preHandler: requireAuth,
      schema: {
        body: z.object({
          displayName: z.string().trim().min(1).max(120).optional(),
          phone: phoneSchema.optional(),
          timezone: z.string().max(64).optional(),
        }),
      },
    },
    async (req) => {
      const b = req.body;
      const set: Partial<typeof users.$inferInsert> = {};
      if (b.displayName !== undefined) set.displayName = b.displayName;
      if (b.phone !== undefined) set.phone = b.phone;
      if (b.timezone !== undefined) set.timezone = b.timezone;
      const [user] = await db.update(users).set(set).where(eq(users.id, req.userId!)).returning();
      if (!user) throw notFound("account");
      return { user: userView(user) };
    },
  );

  // Delete the caller's account (lib/closeAccount.ts says what goes and what stays).
  // The access token is refused immediately; uploaded files go last, fail-soft.
  app.post("/me/delete", { preHandler: requireAuth }, async (req, reply) => {
    const me = req.userId!;
    await deleteAccountData(me);
    markUserDeleted(me);
    req.log.info({ userId: me }, "account deleted");
    void deleteUserUploads(me).catch((err) => req.log.error({ err, userId: me }, "deleting uploads of a deleted account failed"));
    return reply.code(204).send();
  });

  // Register (or refresh) an Expo push token for the caller's device. Upsert on
  // the token so a device shared between accounts follows the current user.
  app.post(
    "/me/push-tokens",
    {
      preHandler: requireAuth,
      schema: { body: z.object({ token: z.string().trim().min(1).max(300), platform: z.enum(["ios", "android"]) }) },
    },
    async (req, reply) => {
      if (!isExpoPushToken(req.body.token)) throw invalid("invalid_push_token");
      await db
        .insert(pushTokens)
        .values({ userId: req.userId!, token: req.body.token, platform: req.body.platform })
        .onConflictDoUpdate({
          target: pushTokens.token,
          set: { userId: req.userId!, platform: req.body.platform, lastSeenAt: sql`now()` },
        });
      return reply.code(204).send();
    },
  );

  // Unregister a push token (on sign-out). Only removes one the caller owns.
  app.delete(
    "/me/push-tokens",
    { preHandler: requireAuth, schema: { body: z.object({ token: z.string().trim().min(1).max(300) }) } },
    async (req, reply) => {
      await db.delete(pushTokens).where(and(eq(pushTokens.token, req.body.token), eq(pushTokens.userId, req.userId!)));
      return reply.code(204).send();
    },
  );
}
