import { asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { db } from "../db/index.js";
import { categories } from "../db/schema.js";

// Public: the service categories a customer picks from and a pro offers. Grouped
// for the UI (home services / professional).
export async function categoryRoutes(fastify: FastifyInstance) {
  fastify.get("/categories", async () => {
    const rows = await db
      .select({ id: categories.id, slug: categories.slug, name: categories.name, groupKey: categories.groupKey, sortOrder: categories.sortOrder })
      .from(categories)
      .where(eq(categories.active, true))
      .orderBy(asc(categories.groupKey), asc(categories.sortOrder));
    return { categories: rows };
  });
}
