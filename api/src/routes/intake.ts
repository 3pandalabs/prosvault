import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { db } from "../db/index.js";
import { categories } from "../db/schema.js";
import { classifyIntake } from "../lib/intake.js";
import { registerRateLimit } from "../plugins/rateLimit.js";

const MINUTE = 60_000;

// E2: "describe your problem" intake. Public (part of the post-a-job flow, which is
// open pre-auth). Classifies free text into likely categories + drafts a title.
export async function intakeRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  app.post(
    "/intake/classify",
    {
      config: { rateLimit: { max: 60, timeWindow: 15 * MINUTE } },
      schema: {
        body: z.object({
          text: z.string().trim().min(3).max(2000),
          // Accepted for symmetry with the post form; categories are shared across regions.
          country: z.enum(["IN", "US"]).optional(),
        }),
      },
    },
    async (req) => {
      const cats = await db
        .select({ id: categories.id, slug: categories.slug, name: categories.name })
        .from(categories)
        .where(eq(categories.active, true));
      return classifyIntake(req.body.text, cats);
    },
  );
}
