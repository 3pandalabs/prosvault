import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { allServiceSlugs } from "@/lib/seo";
import { listProsForSitemap } from "@/lib/apiServer";

// Async: core + SEO landing pages are static, pro profiles are fetched at request
// time (OpenNext-on-Workers has no ISR). If the API is unreachable the pro list is
// skipped so the rest of the sitemap still serves.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const core = ["/", "/pros", "/post", "/services", "/login", "/signup", "/contact", "/community-rules", "/delete-account"];
  const coreEntries: MetadataRoute.Sitemap = core.map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: "weekly",
    priority: path === "/" ? 1 : 0.7,
  }));

  // SEO landing pages: /{category}-in-{city}
  const serviceEntries: MetadataRoute.Sitemap = allServiceSlugs().map((slug) => ({
    url: `${SITE_URL}/${slug}`,
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  // Public pro profiles: /pros/<id>
  let proEntries: MetadataRoute.Sitemap = [];
  try {
    const pros = await listProsForSitemap();
    proEntries = pros.map((p) => ({
      url: `${SITE_URL}/pros/${p.id}`,
      lastModified: new Date(p.updatedAt),
      changeFrequency: "weekly",
      priority: 0.5,
    }));
  } catch {
    // API unreachable at request time — serve the static part of the sitemap.
  }

  return [...coreEntries, ...serviceEntries, ...proEntries];
}
