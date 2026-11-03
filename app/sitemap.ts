import type { MetadataRoute } from "next"

const BASE = process.env.APP_URL || "https://labatagris.com"

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${BASE}/privacidad`, changeFrequency: "yearly", priority: 0.3 },
  ]
}
