import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Public, indexable pages only. Add the policy pages once they are no longer drafts.
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/pricing", "/signup", "/contact"].map((p) => ({ url: `${SITE_URL}${p === "/" ? "" : p}` }));
}
