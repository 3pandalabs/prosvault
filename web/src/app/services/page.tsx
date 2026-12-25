// Hub/index for the SEO landing pages. Links each service to a set of featured
// cities (a crawlable entry point); the full category×city set lives in the
// sitemap and is cross-linked from every landing page.

import type { Metadata } from "next";
import Link from "next/link";
import { CATEGORIES, CITIES, pageSlug, type SeoCategory } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Browse local services",
  description:
    "Hire trusted local pros across India and the US — plumbers, electricians, cleaners, accountants, web developers and more. Post your job free and get quotes.",
  alternates: { canonical: "/services" },
};

const FEATURED_SLUGS = [
  "bengaluru", "mumbai", "delhi", "hyderabad", "pune", "chennai",
  "new-york", "san-francisco", "san-jose", "dallas", "austin", "seattle",
];
const FEATURED_CITIES = FEATURED_SLUGS
  .map((s) => CITIES.find((c) => c.slug === s))
  .filter((c): c is NonNullable<typeof c> => Boolean(c));

function CategoryBlock({ category }: { category: SeoCategory }) {
  return (
    <div className="rounded-xl border border-line bg-card p-5 shadow-sm">
      <h3 className="font-semibold">{category.name}</h3>
      <p className="mt-1 text-sm text-fg-muted">{category.blurb}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {FEATURED_CITIES.map((city) => (
          <Link
            key={city.slug}
            href={`/${pageSlug(category, city)}`}
            className="rounded-full border border-line px-2.5 py-1 text-xs text-fg-muted transition-colors hover:border-accent hover:text-accent-strong"
          >
            {city.name}
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function ServicesHubPage() {
  const home = CATEGORIES.filter((c) => c.groupKey === "home");
  const professional = CATEGORIES.filter((c) => c.groupKey === "professional");

  return (
    <main className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Browse local services</h1>
      <p className="mt-4 max-w-2xl text-lg text-fg-muted">
        Hire trusted local pros across India and the US. Pick a service and city, post your job free, and
        get quotes from verified pros near you.
      </p>

      <section className="mt-12">
        <h2 className="text-2xl font-semibold">Home services</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {home.map((c) => <CategoryBlock key={c.slug} category={c} />)}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-semibold">Professional services</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {professional.map((c) => <CategoryBlock key={c.slug} category={c} />)}
        </div>
      </section>
    </main>
  );
}
