import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { db } from "../db/index.js";
import { env } from "../env.js";

// Ops-only GET /metrics, shared-token bearer. Unset METRICS_TOKEN -> 503 (the
// org convention: the endpoint exists but answers 503 until a token is set).
export async function metricsRoutes(fastify: FastifyInstance) {
  fastify.get("/metrics", async (req, reply) => {
    if (!env.METRICS_TOKEN) return reply.code(503).send({ error: "metrics_disabled" });
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${env.METRICS_TOKEN}`) return reply.code(401).send({ error: "unauthorized" });

    const result = await db.execute<{
      users: number;
      pros: number;
      open_requests: number;
      leads: number;
      quotes: number;
    }>(sql`select
      (select count(*) from users where deleted_at is null)::int as users,
      (select count(*) from pro_profiles)::int as pros,
      (select count(*) from service_requests where status = 'open')::int as open_requests,
      (select count(*) from leads)::int as leads,
      (select count(*) from quotes)::int as quotes`);
    return { app: "prosvault", ok: true, commit: env.GIT_COMMIT, counts: result.rows[0] };
  });
}
