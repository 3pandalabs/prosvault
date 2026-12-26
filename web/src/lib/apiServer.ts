// Server-side API reads for public, crawlable pages (pro profiles, sitemap).
// The rest of the app talks to the API from the browser (see lib/api.ts); these
// run in the Worker during SSR so crawlers get real HTML + metadata. Prefer the
// internal Worker->API host, falling back to the public one, then local dev.
import type { Pro, Review } from "@/lib/api";

const SERVER_API =
  process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

export async function getProServer(id: string): Promise<{ pro: Pro; reviews: Review[] }> {
  const res = await fetch(`${SERVER_API}/pros/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`GET /pros/${id} -> ${res.status}`);
  return res.json();
}

export async function listProsForSitemap(): Promise<{ id: string; updatedAt: string }[]> {
  const res = await fetch(`${SERVER_API}/pros/sitemap`, { cache: "no-store" });
  if (!res.ok) throw new Error(`GET /pros/sitemap -> ${res.status}`);
  const data = (await res.json()) as { pros?: { id: string; updatedAt: string }[] };
  return data.pros ?? [];
}
