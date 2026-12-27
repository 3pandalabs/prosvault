import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { markUserSuspended, requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { LEAD_REFUND_REASONS, leads, messages, proProfiles, REPORT_STATUSES, reports, reviews, serviceRequests, users } from "../db/schema.js";
import { leaveMarketplace } from "../lib/closeAccount.js";
import { conflict, invalid, notFound } from "../lib/errors.js";
import { refundLeadTx, sweepGhostedLeads } from "../lib/leadRefund.js";
import { recomputeRating } from "../lib/pros.js";
import { presignGet } from "../lib/r2.js";
import { num, ratio } from "../lib/stats.js";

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

  // Platform-wide stats dashboard. A handful of aggregate queries (filtered
  // counts, no N+1), run in parallel. Counts are integers; money is minor units
  // split by currency (IN=INR, US=USD). Rates are documented at each formula.
  app.get("/admin/stats", { preHandler: guard }, async () => {
    const [u, p, r, l, q, rev, cat, city, recentUsers, recentReqs] = await Promise.all([
      db.execute<{
        total: number;
        email_verified: number;
        in_c: number;
        us_c: number;
        new_7d: number;
        new_30d: number;
      }>(sql`select
        count(*) filter (where deleted_at is null)::int as total,
        count(*) filter (where deleted_at is null and email_verified_at is not null)::int as email_verified,
        count(*) filter (where deleted_at is null and country = 'IN')::int as in_c,
        count(*) filter (where deleted_at is null and country = 'US')::int as us_c,
        count(*) filter (where deleted_at is null and created_at >= now() - interval '7 days')::int as new_7d,
        count(*) filter (where deleted_at is null and created_at >= now() - interval '30 days')::int as new_30d
        from users`),
      db.execute<{
        total: number;
        active: number;
        paused: number;
        verified: number;
        pending_kyc: number;
        unverified: number;
        in_c: number;
        us_c: number;
        with_no_leads: number;
        new_7d: number;
        in_balance: string;
        us_balance: string;
      }>(sql`select
        count(*)::int as total,
        count(*) filter (where status = 'active')::int as active,
        count(*) filter (where status = 'paused')::int as paused,
        count(*) filter (where verification = 'verified')::int as verified,
        count(*) filter (where verification = 'pending')::int as pending_kyc,
        count(*) filter (where verification = 'unverified')::int as unverified,
        count(*) filter (where country = 'IN')::int as in_c,
        count(*) filter (where country = 'US')::int as us_c,
        count(*) filter (where not exists (select 1 from leads l where l.pro_id = pro_profiles.id))::int as with_no_leads,
        count(*) filter (where created_at >= now() - interval '7 days')::int as new_7d,
        coalesce(sum(wallet_balance_minor) filter (where country = 'IN'), 0)::bigint as in_balance,
        coalesce(sum(wallet_balance_minor) filter (where country = 'US'), 0)::bigint as us_balance
        from pro_profiles`),
      db.execute<{
        total: number;
        open: number;
        matched: number;
        closed: number;
        expired: number;
        closed_with_hire: number;
        in_c: number;
        us_c: number;
        new_7d: number;
        new_30d: number;
        open_no_quotes: number;
      }>(sql`select
        count(*)::int as total,
        count(*) filter (where status = 'open')::int as open,
        count(*) filter (where status = 'matched')::int as matched,
        count(*) filter (where status = 'closed')::int as closed,
        count(*) filter (where status = 'expired')::int as expired,
        count(*) filter (where status = 'closed' and hired_pro_id is not null)::int as closed_with_hire,
        count(*) filter (where country = 'IN')::int as in_c,
        count(*) filter (where country = 'US')::int as us_c,
        count(*) filter (where created_at >= now() - interval '7 days')::int as new_7d,
        count(*) filter (where created_at >= now() - interval '30 days')::int as new_30d,
        count(*) filter (where status = 'open' and not exists (
          select 1 from quotes qq where qq.request_id = service_requests.id and qq.status in ('sent','accepted')
        ))::int as open_no_quotes
        from service_requests`),
      db.execute<{ total: number; available: number; unlocked: number; passed: number; expired: number }>(sql`select
        count(*)::int as total,
        count(*) filter (where status = 'available')::int as available,
        count(*) filter (where status = 'unlocked')::int as unlocked,
        count(*) filter (where status = 'passed')::int as passed,
        count(*) filter (where status = 'expired')::int as expired
        from leads`),
      db.execute<{ total: number; sent: number; accepted: number; declined: number; withdrawn: number }>(sql`select
        count(*)::int as total,
        count(*) filter (where status = 'sent')::int as sent,
        count(*) filter (where status = 'accepted')::int as accepted,
        count(*) filter (where status = 'declined')::int as declined,
        count(*) filter (where status = 'withdrawn')::int as withdrawn
        from quotes`),
      db.execute<{ total: number; avg_stars: number }>(
        sql`select count(*)::int as total, coalesce(avg(stars), 0)::float8 as avg_stars from reviews`,
      ),
      db.execute<{ slug: string; name: string; count: number }>(sql`select c.slug, c.name, count(*)::int as count
        from service_requests sr join categories c on c.id = sr.category_id
        group by c.slug, c.name order by count desc, c.name asc limit 5`),
      db.execute<{ city: string; count: number }>(sql`select city, count(*)::int as count
        from service_requests group by city order by count desc, city asc limit 5`),
      db.execute<{ display_name: string; country: string; created_at: string }>(
        sql`select display_name, country, created_at from users
          where deleted_at is null order by created_at desc limit 5`,
      ),
      db.execute<{ title: string; city: string; status: string; created_at: string }>(
        sql`select title, city, status, created_at from service_requests order by created_at desc limit 5`,
      ),
    ]);

    // Money: top-ups + lead-charge revenue, split by currency. Lead charges are
    // stored as a negative wallet entry, so revenue is the sum of their negation.
    const [topups, leadRev] = await Promise.all([
      db.execute<{
        in_count: number;
        us_count: number;
        in_total: string;
        us_total: string;
        in_gst: string;
        us_gst: string;
      }>(sql`select
        count(*) filter (where country = 'IN')::int as in_count,
        count(*) filter (where country = 'US')::int as us_count,
        coalesce(sum(total_minor) filter (where country = 'IN'), 0)::bigint as in_total,
        coalesce(sum(total_minor) filter (where country = 'US'), 0)::bigint as us_total,
        coalesce(sum(gst_minor) filter (where country = 'IN'), 0)::bigint as in_gst,
        coalesce(sum(gst_minor) filter (where country = 'US'), 0)::bigint as us_gst
        from wallet_topups where status = 'paid'`),
      db.execute<{ in_minor: string; us_minor: string }>(sql`select
        coalesce(sum(-we.amount_minor) filter (where pp.country = 'IN'), 0)::bigint as in_minor,
        coalesce(sum(-we.amount_minor) filter (where pp.country = 'US'), 0)::bigint as us_minor
        from wallet_entries we join pro_profiles pp on pp.id = we.pro_id
        where we.kind = 'lead_charge'`),
    ]);

    const U = u.rows[0];
    const P = p.rows[0];
    const R = r.rows[0];
    const L = l.rows[0];
    const Q = q.rows[0];
    const T = topups.rows[0];
    const LR = leadRev.rows[0];

    return {
      users: {
        total: U.total,
        emailVerified: U.email_verified,
        byCountry: { IN: U.in_c, US: U.us_c },
        newLast7d: U.new_7d,
        newLast30d: U.new_30d,
      },
      pros: {
        total: P.total,
        active: P.active,
        paused: P.paused,
        verified: P.verified,
        pendingKyc: P.pending_kyc,
        unverified: P.unverified,
        byCountry: { IN: P.in_c, US: P.us_c },
        withNoLeads: P.with_no_leads,
        newLast7d: P.new_7d,
      },
      requests: {
        total: R.total,
        byStatus: { open: R.open, matched: R.matched, closed: R.closed, expired: R.expired },
        byCountry: { IN: R.in_c, US: R.us_c },
        newLast7d: R.new_7d,
        newLast30d: R.new_30d,
        openWithNoQuotes: R.open_no_quotes,
      },
      leads: {
        total: L.total,
        byStatus: { available: L.available, unlocked: L.unlocked, passed: L.passed, expired: L.expired },
        // unlocked / total
        unlockRate: ratio(L.unlocked, L.total),
      },
      quotes: {
        total: Q.total,
        byStatus: { sent: Q.sent, accepted: Q.accepted, declined: Q.declined, withdrawn: Q.withdrawn },
        // quotes / requests
        avgPerRequest: ratio(Q.total, R.total),
        // accepted / (currently-sent + accepted); approximate (a quote leaves 'sent' once decided)
        acceptanceRate: ratio(Q.accepted, Q.sent + Q.accepted),
      },
      reviews: { total: rev.rows[0].total, avgStars: Math.round(rev.rows[0].avg_stars * 100) / 100 },
      conversion: {
        // (matched + closed-with-a-hire) / total requests — requests that reached a pro match.
        requestsMatchedRate: ratio(R.matched + R.closed_with_hire, R.total),
      },
      money: {
        walletBalanceTotalMinor: { IN: num(P.in_balance), US: num(P.us_balance) },
        topupsCount: { IN: T.in_count, US: T.us_count },
        topupsTotalMinor: { IN: num(T.in_total), US: num(T.us_total) },
        gstCollectedMinor: { IN: num(T.in_gst), US: num(T.us_gst) },
        leadChargeRevenueMinor: { IN: num(LR.in_minor), US: num(LR.us_minor) },
      },
      topCategories: cat.rows.map((c) => ({ slug: c.slug, name: c.name, count: c.count })),
      topCities: city.rows.map((c) => ({ city: c.city, count: c.count })),
      recent: {
        signups: recentUsers.rows.map((s) => ({
          displayName: s.display_name,
          country: s.country,
          createdAt: new Date(s.created_at).toISOString(),
        })),
        requests: recentReqs.rows.map((rq) => ({
          title: rq.title,
          city: rq.city,
          status: rq.status,
          createdAt: new Date(rq.created_at).toISOString(),
        })),
      },
    };
  });

  app.post("/admin/pros/:id/verify", { preHandler: guard, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    return decide(req.params.id, "verified");
  });

  app.post("/admin/pros/:id/reject", { preHandler: guard, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    return decide(req.params.id, "rejected");
  });

  // Lead refund ("Fair Shot", A1): credit an unlocked lead's charge back to the pro.
  // Flag a single lead invalid (bad contact, duplicate, withdrawn job) and refund it.
  // 404 if the lead doesn't exist; 409 if it isn't unlocked or is already refunded.
  app.post(
    "/admin/leads/:id/refund",
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: UUID }),
        body: z.object({ reason: z.enum(LEAD_REFUND_REASONS).default("invalid_contact"), note: z.string().max(500).optional() }),
      },
    },
    async (req) => {
      await db.transaction(async (tx) => {
        const [lead] = await tx
          .select({ id: leads.id, status: leads.status, refundedAt: leads.refundedAt })
          .from(leads)
          .where(eq(leads.id, req.params.id))
          .for("update")
          .limit(1);
        if (!lead) throw notFound("lead");
        if (lead.status !== "unlocked") throw conflict("lead_not_unlocked");
        if (lead.refundedAt) throw conflict("lead_already_refunded");
        await refundLeadTx(tx, lead.id, req.body.reason, req.body.note);
      });
      return { refunded: true };
    },
  );

  // Refund all currently-ghosted leads (customer never replied within `hours`, default
  // 72). No scheduler exists yet, so a reviewer runs this; safe to call repeatedly.
  app.post(
    "/admin/leads/refund-ghosted",
    { preHandler: guard, schema: { body: z.object({ hours: z.coerce.number().int().min(1).max(720).optional() }).optional() } },
    async (req) => {
      return sweepGhostedLeads(req.body?.hours);
    },
  );

  // Moderation queue: reports from users, newest first.
  app.get(
    "/admin/reports",
    { preHandler: guard, schema: { querystring: z.object({ status: z.enum(REPORT_STATUSES).default("open") }) } },
    async (req) => {
      const reporter = alias(users, "reporter");
      const reported = alias(users, "reported");
      const rows = await db
        .select({ r: reports, reporter, reported })
        .from(reports)
        .innerJoin(reporter, eq(reporter.id, reports.reporterId))
        .leftJoin(reported, eq(reported.id, reports.reportedUserId))
        .where(eq(reports.status, req.query.status))
        .orderBy(desc(reports.createdAt))
        .limit(100);
      return {
        reports: rows.map(({ r, reporter: by, reported: who }) => ({
          id: r.id,
          targetType: r.targetType,
          targetId: r.targetId,
          reason: r.reason,
          details: r.details,
          contentSnapshot: r.contentSnapshot,
          status: r.status,
          reviewNote: r.reviewNote,
          reviewedAt: r.reviewedAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
          reporter: { id: by.id, email: by.email, displayName: by.displayName },
          reportedUser: who ? { id: who.id, email: who.email, displayName: who.displayName, suspended: who.suspendedAt !== null } : null,
        })),
      };
    },
  );

  // Close a report, optionally acting on it. Closes every open report on the same
  // target, since the decision is about the target.
  app.post(
    "/admin/reports/:id/resolve",
    {
      preHandler: guard,
      schema: {
        params: z.object({ id: UUID }),
        body: z.object({
          status: z.enum(["reviewed", "dismissed"]),
          action: z.enum(["none", "remove_content", "suspend_user"]).default("none"),
          note: z.string().trim().max(1000).optional(),
        }),
      },
    },
    async (req) => {
      const { status, action, note } = req.body;
      if (status === "dismissed" && action !== "none") throw invalid("dismissed_takes_no_action");
      const suspendedId = await db.transaction(async (tx) => {
        const [r] = await tx.select().from(reports).where(eq(reports.id, req.params.id)).for("update").limit(1);
        if (!r) throw notFound("report");
        if (r.status !== "open") throw conflict("report_already_resolved");

        if (action === "remove_content") {
          if (r.targetType === "message") {
            await tx.update(messages).set({ body: "Message removed by ProsVault" }).where(eq(messages.id, r.targetId));
          } else if (r.targetType === "review") {
            const [rev] = await tx.update(reviews).set({ hiddenAt: sql`now()` }).where(eq(reviews.id, r.targetId)).returning({ proId: reviews.proId });
            if (rev) await recomputeRating(tx, rev.proId);
          } else if (r.targetType === "request") {
            await tx
              .update(serviceRequests)
              .set({ title: "Job removed by ProsVault", description: "", photoKeys: [], updatedAt: sql`now()` })
              .where(eq(serviceRequests.id, r.targetId));
            await tx
              .update(serviceRequests)
              .set({ status: "closed" })
              .where(and(eq(serviceRequests.id, r.targetId), inArray(serviceRequests.status, ["open", "matched"])));
          } else {
            throw invalid("nothing_to_remove"); // a profile or booking: suspend the user instead
          }
        }
        if (action === "suspend_user") {
          if (!r.reportedUserId) throw invalid("no_reported_user");
          const [u] = await tx.select({ isAdmin: users.isPlatformAdmin }).from(users).where(eq(users.id, r.reportedUserId)).limit(1);
          if (u?.isAdmin) throw conflict("cannot_suspend_admin");
          await tx.update(users).set({ suspendedAt: sql`now()` }).where(eq(users.id, r.reportedUserId));
          await leaveMarketplace(tx, r.reportedUserId);
        }
        await tx
          .update(reports)
          .set({ status, reviewedBy: req.userId!, reviewedAt: sql`now()`, reviewNote: [action !== "none" ? action : "", note ?? ""].filter(Boolean).join(": ") || null })
          .where(and(eq(reports.targetType, r.targetType), eq(reports.targetId, r.targetId), eq(reports.status, "open")));
        return action === "suspend_user" ? r.reportedUserId : null;
      });
      if (suspendedId) markUserSuspended(suspendedId, true);
      return { ok: true };
    },
  );

  // Undo a suspension. Their pro profile stays paused until they reactivate it.
  app.post("/admin/users/:id/unsuspend", { preHandler: guard, schema: { params: z.object({ id: UUID }) } }, async (req) => {
    const [u] = await db
      .update(users)
      .set({ suspendedAt: null })
      .where(and(eq(users.id, req.params.id), sql`${users.suspendedAt} is not null`))
      .returning({ id: users.id });
    if (!u) throw notFound("user");
    markUserSuspended(u.id, false);
    return { ok: true };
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
