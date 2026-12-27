import cors from "@fastify/cors";
import Fastify, { type FastifyError } from "fastify";
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import { authPlugin } from "./auth/plugin.js";
import { env } from "./env.js";
import { DomainError } from "./lib/errors.js";
import { loggerOptions } from "./lib/logRedact.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes } from "./routes/auth.js";
import { availabilityRoutes } from "./routes/availability.js";
import { blockRoutes } from "./routes/blocks.js";
import { bookingRoutes } from "./routes/bookings.js";
import { categoryRoutes } from "./routes/categories.js";
import { chatRoutes } from "./routes/chat.js";
import { contactRoutes } from "./routes/contact.js";
import { intakeRoutes } from "./routes/intake.js";
import { leadRoutes } from "./routes/leads.js";
import { metricsRoutes } from "./routes/metrics.js";
import { proRoutes } from "./routes/pros.js";
import { quoteRoutes } from "./routes/quotes.js";
import { referralRoutes } from "./routes/referrals.js";
import { reportRoutes } from "./routes/reports.js";
import { requestRoutes } from "./routes/requests.js";
import { reviewRoutes } from "./routes/reviews.js";
import { uploadRoutes } from "./routes/uploads.js";
import { userRoutes } from "./routes/users.js";
import { walletRoutes } from "./routes/wallet.js";
import { webhookRoutes } from "./routes/webhooks.js";

// Builds the whole API without listening, so tests can drive it with app.inject().
export async function buildApp() {
  const app = Fastify({
    // Paths only: query strings (search terms) never reach the logs.
    logger: loggerOptions,
    // Traefik (and Cloudflare) sit in front; without this req.ip is the proxy.
    trustProxy: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cors, { origin: env.CORS_ORIGINS, credentials: true });
  await app.register(authPlugin);

  const startedAt = new Date().toISOString();
  // `ok` is what the container health check reads; its shape must not change.
  app.get("/health", async () => ({ ok: true, commit: env.GIT_COMMIT, startedAt }));

  app.setErrorHandler((err: FastifyError & { code?: string; publicCode?: string }, req, reply) => {
    if (err instanceof DomainError) {
      return reply.code(err.status).send({ error: err.message, code: err.code, ...(err.details ?? {}) });
    }
    if (err.validation) {
      return reply.code(400).send({ error: err.message || "invalid_request", code: "VALIDATION" });
    }
    // Rate limiting (plugins/rateLimit.ts) carries a caller-facing code.
    if (err.publicCode) {
      return reply.code(err.statusCode ?? 429).send({ error: err.publicCode });
    }
    if (err.code === "23505") return reply.code(409).send({ error: "conflict", code: "CONFLICT" });
    if (err.code === "23514") return reply.code(400).send({ error: "invalid_request", code: "VALIDATION" });
    const status = err.statusCode ?? 500;
    if (status < 500) return reply.code(status).send({ error: err.code ?? "bad_request" });
    req.log.error(err);
    return reply.code(status).send({ error: "internal_error" });
  });

  await app.register(authRoutes);
  await app.register(userRoutes);
  await app.register(categoryRoutes);
  await app.register(proRoutes);
  await app.register(availabilityRoutes);
  await app.register(bookingRoutes);
  await app.register(requestRoutes);
  await app.register(leadRoutes);
  await app.register(intakeRoutes);
  await app.register(quoteRoutes);
  await app.register(referralRoutes);
  await app.register(reviewRoutes);
  await app.register(walletRoutes);
  await app.register(webhookRoutes);
  await app.register(uploadRoutes);
  await app.register(chatRoutes);
  await app.register(blockRoutes);
  await app.register(reportRoutes);
  await app.register(adminRoutes);
  await app.register(contactRoutes);
  await app.register(metricsRoutes);

  return app;
}
