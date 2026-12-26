import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // "/pro/" (trailing slash) blocks the authed pro pages (/pro/onboard,
      // /pro/verify) WITHOUT blocking the public directory /pros and profiles
      // /pros/<id> — a bare "/pro" prefix-matched and hid those from crawlers.
      disallow: ["/dashboard", "/wallet", "/pro/", "/admin"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
