import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Private pages are not disallowed here: crawlers must be able to read their noindex tag.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
