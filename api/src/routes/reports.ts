import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { bookings, conversations, leads, messages, proProfiles, REPORT_REASONS, REPORT_TARGETS, reports, reviews, serviceRequests, users } from "../db/schema.js";
import { env } from "../env.js";
import { invalid, notFound } from "../lib/errors.js";
import { mailerConfigured, sendMail } from "../lib/mailer.js";
import { proByUser } from "../lib/pros.js";
import { registerRateLimit } from "../plugins/rateLimit.js";

const UUID = z.string().uuid();
const HOUR = 60 * 60_000;

type Target = { userId: string; snapshot: string };

// Loads the reported thing if the caller is allowed to see it (404 otherwise, so
// this is no existence oracle), with whose it is and its text right now.
async function loadTarget(me: string, type: (typeof REPORT_TARGETS)[number], id: string): Promise<Target> {
  switch (type) {
    case "pro": {
      const [p] = await db
        .select({ userId: proProfiles.userId, name: proProfiles.businessName, bio: proProfiles.bio, deletedAt: users.deletedAt })
        .from(proProfiles)
        .innerJoin(users, eq(users.id, proProfiles.userId))
        .where(eq(proProfiles.id, id))
        .limit(1);
      if (!p || p.deletedAt) throw notFound("pro");
      return { userId: p.userId, snapshot: `${p.name}\n${p.bio}` };
    }
    case "review": {
      const [r] = await db
        .select({ r: reviews, proUserId: proProfiles.userId })
        .from(reviews)
        .innerJoin(proProfiles, eq(proProfiles.id, reviews.proId))
        .where(and(eq(reviews.id, id), sql`${reviews.hiddenAt} is null`))
        .limit(1);
      if (!r) throw notFound("review");
      const snapshot = `${r.r.stars}/5 ${r.r.comment ?? ""}${r.r.proReply ? `\nReply: ${r.r.proReply}` : ""}`;
      // The review's own author can only be reporting the pro's reply.
      if (r.r.customerId === me && r.r.proReply) return { userId: r.proUserId, snapshot };
      return { userId: r.r.customerId, snapshot };
    }
    case "request": {
      const pro = await proByUser(me);
      if (!pro) throw notFound("request");
      const [r] = await db
        .select({ userId: serviceRequests.customerId, title: serviceRequests.title, description: serviceRequests.description })
        .from(leads)
        .innerJoin(serviceRequests, eq(serviceRequests.id, leads.requestId))
        .where(and(eq(leads.requestId, id), eq(leads.proId, pro.id)))
        .limit(1);
      if (!r) throw notFound("request");
      return { userId: r.userId, snapshot: `${r.title}\n${r.description}` };
    }
    case "message": {
      const [m] = await db
        .select({ senderId: messages.senderId, body: messages.body, customerId: conversations.customerId, proUserId: conversations.proUserId })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(eq(messages.id, id))
        .limit(1);
      if (!m || (m.customerId !== me && m.proUserId !== me)) throw notFound("message");
      return { userId: m.senderId, snapshot: m.body };
    }
    case "booking": {
      const [b] = await db
        .select({ customerId: bookings.customerId, proUserId: proProfiles.userId, note: bookings.note })
        .from(bookings)
        .innerJoin(proProfiles, eq(proProfiles.id, bookings.proId))
        .where(eq(bookings.id, id))
        .limit(1);
      if (!b || (b.customerId !== me && b.proUserId !== me)) throw notFound("booking");
      return { userId: b.customerId === me ? b.proUserId : b.customerId, snapshot: b.note };
    }
  }
}

export async function reportRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.post(
    "/reports",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 20, timeWindow: HOUR, keyGenerator: (req) => `user:${req.userId}` } },
      schema: {
        body: z.object({
          targetType: z.enum(REPORT_TARGETS),
          targetId: UUID,
          reason: z.enum(REPORT_REASONS),
          details: z.string().trim().max(2000).optional(),
        }),
      },
    },
    async (req, reply) => {
      const me = req.userId!;
      const { targetType, targetId, reason, details } = req.body;
      const target = await loadTarget(me, targetType, targetId);
      if (target.userId === me) throw invalid("cannot_report_self");

      const [created] = await db
        .insert(reports)
        .values({ reporterId: me, targetType, targetId, reason, details: details || null, reportedUserId: target.userId, contentSnapshot: target.snapshot })
        .onConflictDoNothing()
        .returning({ id: reports.id });
      if (created && mailerConfigured()) {
        // Tells the reviewers there is something to look at. No user content in the mail.
        const url = `${env.WEB_ORIGIN}/admin/reports`;
        const text = `A user reported a ${targetType} (${reason}). Review it: ${url}`;
        void sendMail(
          [{ to: env.OPS_EMAIL, subject: `ProsVault report: ${targetType} (${reason})`, text, html: `<p>A user reported a ${targetType} (${reason}).</p><p><a href="${url}">Review it</a></p>` }],
          (m) => req.log.info({ reportId: created.id }, m),
        ).catch((err) => req.log.warn({ err }, "report alert failed"));
      }
      // Reporting the same thing again while a report is open is a no-op.
      return reply.code(201).send({ ok: true });
    },
  );
}
