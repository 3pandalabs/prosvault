// Seeds the service categories (launch set: home services + professional/misc).
// Idempotent — upserts on slug — so it is safe to re-run after adding categories.
// Run by hand: `npm run seed` (dev) / `node dist/db/seed.js` (prod). NOT in the
// Dockerfile CMD; it creates no accounts.
import "dotenv/config";
import { db, pool } from "./index.js";
import { categories } from "./schema.js";

type Seed = { slug: string; name: string; groupKey: "home" | "professional"; sortOrder: number };

const CATEGORIES: Seed[] = [
  // Home services
  { slug: "plumbing", name: "Plumbing", groupKey: "home", sortOrder: 10 },
  { slug: "electrical", name: "Electrical", groupKey: "home", sortOrder: 20 },
  { slug: "home-cleaning", name: "Home & deep cleaning", groupKey: "home", sortOrder: 30 },
  { slug: "painting", name: "Painting", groupKey: "home", sortOrder: 40 },
  { slug: "carpentry", name: "Carpentry", groupKey: "home", sortOrder: 50 },
  { slug: "pest-control", name: "Pest control", groupKey: "home", sortOrder: 60 },
  { slug: "appliance-repair", name: "Appliance repair", groupKey: "home", sortOrder: 70 },
  { slug: "ac-service", name: "AC service & repair", groupKey: "home", sortOrder: 80 },
  { slug: "home-renovation", name: "Home renovation", groupKey: "home", sortOrder: 90 },
  { slug: "gardening", name: "Gardening & landscaping", groupKey: "home", sortOrder: 100 },

  // Professional / misc
  { slug: "accounting", name: "Accounting & CA", groupKey: "professional", sortOrder: 10 },
  { slug: "legal", name: "Legal services", groupKey: "professional", sortOrder: 20 },
  { slug: "web-development", name: "Web & app development", groupKey: "professional", sortOrder: 30 },
  { slug: "graphic-design", name: "Graphic & logo design", groupKey: "professional", sortOrder: 40 },
  { slug: "digital-marketing", name: "Digital marketing", groupKey: "professional", sortOrder: 50 },
  { slug: "content-writing", name: "Content writing", groupKey: "professional", sortOrder: 60 },
  { slug: "business-consulting", name: "Business consulting", groupKey: "professional", sortOrder: 70 },
  { slug: "packers-movers", name: "Packers & movers", groupKey: "professional", sortOrder: 80 },
  { slug: "photography", name: "Photography & videography", groupKey: "professional", sortOrder: 90 },
  { slug: "it-support", name: "IT support", groupKey: "professional", sortOrder: 100 },
];

async function main() {
  for (const c of CATEGORIES) {
    await db
      .insert(categories)
      .values({ slug: c.slug, name: c.name, groupKey: c.groupKey, sortOrder: c.sortOrder })
      .onConflictDoUpdate({
        target: categories.slug,
        set: { name: c.name, groupKey: c.groupKey, sortOrder: c.sortOrder, active: true },
      });
  }
  console.log(`Seeded ${CATEGORIES.length} categories.`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
