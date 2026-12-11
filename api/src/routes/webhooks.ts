import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { db } from "../db/index.js";
import { walletTopups } from "../db/schema.js";
import { env } from "../env.js";
import { confirmTopupPaid } from "../lib/topups.js";
import { verifyRazorpaySignature, verifyStripeSignature } from "../payments/signatures.js";

// Gateway webhooks — UNAUTHENTICATED (no JWT): a gateway, not a user, calls these.
// The ONLY trust is the HMAC signature over the RAW request body, so this plugin
// installs a raw-body JSON parser (the default parser discards the exact bytes
// HMAC needs). A verified success event credits the matching top-up idempotently
// (confirmTopupPaid guards on status, so a replay never double-credits). We ack
// 200 for anything verified-but-irrelevant so the gateway stops retrying, and
// 400 only when the signature fails.

type RawReq = FastifyRequest & { rawBody?: string };

function header(req: FastifyRequest, name: string): string {
  const v = req.headers[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

function get(obj: unknown, path: string[]): unknown {
  let cur: unknown = obj;
  for (const k of path) {
    if (cur && typeof cur === "object" && k in (cur as Record<string, unknown>)) cur = (cur as Record<string, unknown>)[k];
    else return undefined;
  }
  return cur;
}

// Resolve our topup id for a verified event: prefer the id we embedded in the
// gateway's notes/metadata; fall back to the stored gateway reference.
async function resolveTopupId(
  provider: "razorpay" | "stripe",
  embeddedId: unknown,
  gatewayRef: unknown,
): Promise<string | null> {
  if (typeof embeddedId === "string" && embeddedId) return embeddedId;
  if (typeof gatewayRef === "string" && gatewayRef) {
    const [row] = await db
      .select({ id: walletTopups.id })
      .from(walletTopups)
      .where(and(eq(walletTopups.provider, provider), eq(walletTopups.providerRef, gatewayRef)))
      .limit(1);
    return row?.id ?? null;
  }
  return null;
}

export async function webhookRoutes(fastify: FastifyInstance) {
  // Keep the raw body (string) alongside the parsed JSON, scoped to this plugin.
  fastify.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    (req as RawReq).rawBody = body as string;
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch (err) {
      done(err as Error);
    }
  });

  // --- IN: Razorpay -------------------------------------------------------
  fastify.post("/webhooks/razorpay", async (req, reply) => {
    const raw = (req as RawReq).rawBody ?? "";
    const sig = header(req, "x-razorpay-signature");
    if (!verifyRazorpaySignature(raw, sig, env.RAZORPAY_WEBHOOK_SECRET)) {
      return reply.code(400).send({ error: "invalid_signature" });
    }
    const body = req.body as unknown;
    const event = get(body, ["event"]);
    // We credit only on a captured payment / paid order.
    if (event !== "payment.captured" && event !== "order.paid") {
      return reply.code(200).send({ ok: true, ignored: true });
    }
    const embedded =
      get(body, ["payload", "payment", "entity", "notes", "topupId"]) ??
      get(body, ["payload", "order", "entity", "notes", "topupId"]);
    const gatewayRef =
      get(body, ["payload", "payment", "entity", "order_id"]) ?? get(body, ["payload", "order", "entity", "id"]);
    const topupId = await resolveTopupId("razorpay", embedded, gatewayRef);
    if (!topupId) return reply.code(200).send({ ok: true, ignored: true });
    const result = await confirmTopupPaid(topupId, { provider: "razorpay" });
    return reply.code(200).send({ ok: true, result: result.status });
  });

  // --- US: Stripe ---------------------------------------------------------
  fastify.post("/webhooks/stripe", async (req, reply) => {
    const raw = (req as RawReq).rawBody ?? "";
    const sig = header(req, "stripe-signature");
    if (!verifyStripeSignature(raw, sig, env.STRIPE_WEBHOOK_SECRET)) {
      return reply.code(400).send({ error: "invalid_signature" });
    }
    const body = req.body as unknown;
    const type = get(body, ["type"]);
    if (type !== "checkout.session.completed") {
      return reply.code(200).send({ ok: true, ignored: true });
    }
    // Only credit a session that actually paid.
    const paid = get(body, ["data", "object", "payment_status"]);
    if (paid !== "paid") return reply.code(200).send({ ok: true, ignored: true });
    const embedded =
      get(body, ["data", "object", "metadata", "topupId"]) ?? get(body, ["data", "object", "client_reference_id"]);
    const gatewayRef = get(body, ["data", "object", "id"]);
    const topupId = await resolveTopupId("stripe", embedded, gatewayRef);
    if (!topupId) return reply.code(200).send({ ok: true, ignored: true });
    const result = await confirmTopupPaid(topupId, { provider: "stripe" });
    return reply.code(200).send({ ok: true, result: result.status });
  });
}
