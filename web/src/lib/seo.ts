// Static data for the SEO landing pages (`/{category}-in-{city}`), e.g.
// "plumbers-in-bengaluru", "web-developers-in-new-york". Like TransitVault's
// /routes, this is checked-in content: the pages render from this module and
// never hit the API, so they stay cheap and work before there is any liquidity.
// The city list is curated (major IN + US metros), not thin auto-spun combos.

import type { Country } from "@/lib/api";

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type SeoCategory = {
  /** matches the API category slug (for /pros?category= and /post?category=) */
  slug: string;
  /** service name, as seeded in the API */
  name: string;
  /** keyword-rich URL fragment, e.g. "plumbers" -> plumbers-in-<city> */
  urlKey: string;
  /** plural pro noun for headings, e.g. "Plumbers in Bengaluru" */
  plural: string;
  /** one short phrase describing the work */
  blurb: string;
  groupKey: "home" | "professional";
};

export type SeoCity = { name: string; slug: string; country: Country };

// 20 launch categories — must mirror api/src/db/seed.ts slugs.
export const CATEGORIES: SeoCategory[] = [
  { slug: "plumbing", name: "Plumbing", urlKey: "plumbers", plural: "Plumbers", blurb: "leak repairs, fittings, and bathroom and kitchen plumbing", groupKey: "home" },
  { slug: "electrical", name: "Electrical", urlKey: "electricians", plural: "Electricians", blurb: "wiring, fixtures, repairs and safety checks", groupKey: "home" },
  { slug: "home-cleaning", name: "Home & deep cleaning", urlKey: "home-cleaners", plural: "Home cleaners", blurb: "deep cleaning, move-in/out and regular home cleaning", groupKey: "home" },
  { slug: "painting", name: "Painting", urlKey: "painters", plural: "Painters", blurb: "interior and exterior painting and touch-ups", groupKey: "home" },
  { slug: "carpentry", name: "Carpentry", urlKey: "carpenters", plural: "Carpenters", blurb: "furniture, repairs, fittings and custom woodwork", groupKey: "home" },
  { slug: "pest-control", name: "Pest control", urlKey: "pest-control-services", plural: "Pest control services", blurb: "termite, cockroach, rodent and general pest treatment", groupKey: "home" },
  { slug: "appliance-repair", name: "Appliance repair", urlKey: "appliance-repair-services", plural: "Appliance repair services", blurb: "washing machine, refrigerator, microwave and more", groupKey: "home" },
  { slug: "ac-service", name: "AC service & repair", urlKey: "ac-repair-services", plural: "AC service & repair pros", blurb: "AC installation, servicing, gas refill and repair", groupKey: "home" },
  { slug: "home-renovation", name: "Home renovation", urlKey: "home-renovation-contractors", plural: "Home renovation contractors", blurb: "remodeling, civil work and full home renovation", groupKey: "home" },
  { slug: "gardening", name: "Gardening & landscaping", urlKey: "gardeners", plural: "Gardeners & landscapers", blurb: "garden maintenance, landscaping and plant care", groupKey: "home" },
  { slug: "accounting", name: "Accounting & CA", urlKey: "accountants", plural: "Accountants & CAs", blurb: "bookkeeping, tax filing, GST and audits", groupKey: "professional" },
  { slug: "legal", name: "Legal services", urlKey: "lawyers", plural: "Lawyers", blurb: "contracts, property, family and business legal help", groupKey: "professional" },
  { slug: "web-development", name: "Web & app development", urlKey: "web-developers", plural: "Web & app developers", blurb: "websites, web apps and mobile apps", groupKey: "professional" },
  { slug: "graphic-design", name: "Graphic & logo design", urlKey: "graphic-designers", plural: "Graphic & logo designers", blurb: "logos, branding and marketing creatives", groupKey: "professional" },
  { slug: "digital-marketing", name: "Digital marketing", urlKey: "digital-marketers", plural: "Digital marketers", blurb: "SEO, social media, ads and growth", groupKey: "professional" },
  { slug: "content-writing", name: "Content writing", urlKey: "content-writers", plural: "Content writers", blurb: "blogs, website copy and marketing content", groupKey: "professional" },
  { slug: "business-consulting", name: "Business consulting", urlKey: "business-consultants", plural: "Business consultants", blurb: "strategy, operations and startup advice", groupKey: "professional" },
  { slug: "packers-movers", name: "Packers & movers", urlKey: "packers-and-movers", plural: "Packers & movers", blurb: "home and office shifting, packing and transport", groupKey: "professional" },
  { slug: "photography", name: "Photography & videography", urlKey: "photographers", plural: "Photographers & videographers", blurb: "events, portraits, product and video shoots", groupKey: "professional" },
  { slug: "it-support", name: "IT support", urlKey: "it-support-services", plural: "IT support services", blurb: "computer, network and software support", groupKey: "professional" },
];

// Curated major metros. India first, then the US (strong-diaspora metros too).
const IN_CITY_NAMES = [
  "Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai", "Kolkata",
  "Ahmedabad", "Gurugram", "Noida", "Jaipur", "Surat", "Lucknow", "Chandigarh",
  "Indore", "Nagpur", "Coimbatore", "Kochi", "Visakhapatnam", "Bhopal",
  "Vadodara", "Thane", "Patna", "Ludhiana", "Mysuru",
];
const US_CITY_NAMES = [
  "New York", "Los Angeles", "Chicago", "Houston", "Dallas", "Austin",
  "San Francisco", "San Jose", "Seattle", "Boston", "Atlanta", "Washington DC",
  "Phoenix", "Philadelphia", "San Diego", "Denver", "Charlotte", "Raleigh",
  "Fremont", "Edison", "Jersey City", "Sunnyvale", "Plano", "Irving", "Miami",
];

export const CITIES: SeoCity[] = [
  ...IN_CITY_NAMES.map((name) => ({ name, slug: slugify(name), country: "IN" as Country })),
  ...US_CITY_NAMES.map((name) => ({ name, slug: slugify(name), country: "US" as Country })),
];

export type ServicePage = { category: SeoCategory; city: SeoCity };

export function pageSlug(category: SeoCategory, city: SeoCity): string {
  return `${category.urlKey}-in-${city.slug}`;
}

// Precompute every valid page slug -> {category, city}. Lookup-based parsing
// avoids ambiguity from hyphens in category/city slugs.
const PAGES: Map<string, ServicePage> = (() => {
  const m = new Map<string, ServicePage>();
  for (const category of CATEGORIES) {
    for (const city of CITIES) {
      m.set(pageSlug(category, city), { category, city });
    }
  }
  return m;
})();

export function getServicePage(slug: string): ServicePage | null {
  return PAGES.get(slug) ?? null;
}

export function allServiceSlugs(): string[] {
  return [...PAGES.keys()];
}

export function citiesByCountry(country: Country): SeoCity[] {
  return CITIES.filter((c) => c.country === country);
}

/** "pay them directly over UPI" (IN) / "pay them directly in your payment app" (US). */
export function payPhrase(country: Country): string {
  return country === "IN" ? "pay them directly over UPI" : "pay them directly in your payment app (Venmo, Zelle, Cash App or PayPal)";
}

export function pageTitle(p: ServicePage): string {
  return `${p.category.plural} in ${p.city.name}`;
}

export function pageDescription(p: ServicePage): string {
  return `Find and hire trusted ${p.category.plural.toLowerCase()} in ${p.city.name} for ${p.category.blurb}. Post your job free, compare quotes from verified local pros, then hire the one you like and ${payPhrase(p.city.country)}.`;
}
