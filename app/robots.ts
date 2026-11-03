import type { MetadataRoute } from "next"

const BASE = process.env.APP_URL || "https://labatagris.com"

// Solo la landing y la política de privacidad se indexan; la plataforma pide ingreso (fase B, ADR-036).
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/$", "/privacidad"],
        disallow: ["/inicio", "/cuidado", "/admin", "/login", "/api", "/patients", "/consultations", "/schedule", "/metrics", "/profile", "/invite", "/reset-password", "/auth"],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
  }
}
