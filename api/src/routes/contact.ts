import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { env } from "../env.js";
import { sendMail } from "../lib/mailer.js";
import { registerRateLimit } from "../plugins/rateLimit.js";

const MINUTE = 60_000;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Relays the web /contact form to the ops inbox, Reply-To = the sender. Fail-soft.
export async function contactRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.post(
    "/contact",
    {
      config: { rateLimit: { max: 10, timeWindow: 60 * MINUTE } },
      schema: {
        body: z.object({
          name: z.string().trim().min(1).max(120),
          email: z.string().email().max(320),
          message: z.string().trim().min(1).max(5000),
        }),
      },
    },
    async (req, reply) => {
      const { name, email, message } = req.body;
      const subject = `ProsVault contact: ${name}`;
      await sendMail(
        [
          {
            to: env.OPS_EMAIL,
            replyTo: email,
            subject,
            text: `From: ${name} <${email}>\n\n${message}`,
            html: `<p><b>From:</b> ${esc(name)} &lt;${esc(email)}&gt;</p><p style="white-space:pre-wrap">${esc(message)}</p>`,
          },
        ],
        (m) => req.log.info(m),
      ).catch((err) => req.log.warn({ err }, "contact relay failed"));
      return reply.code(202).send({ ok: true });
    },
  );
}
