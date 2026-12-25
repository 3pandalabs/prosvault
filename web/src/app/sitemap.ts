import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { allServiceSlugs } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const core = ["/", "/pros", "/post", "/services", "/login", "/signup", "/contact"];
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

  return [...coreEntries, ...serviceEntries];
}
