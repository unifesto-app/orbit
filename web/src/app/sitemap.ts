import type { MetadataRoute } from "next";
import { SITE } from "./site";

// The site's pages. Each opening's own page is found from /careers. Dates are the day each last changed.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE, lastModified: "2026-12-04", changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/terms`, lastModified: "2026-12-04", changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/privacy`, lastModified: "2026-12-06", changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/careers`, lastModified: "2026-11-22", changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE}/for-hosts`, lastModified: "2026-12-07", changeFrequency: "monthly", priority: 0.6 },
  ];
}
