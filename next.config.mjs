import createNextIntlPlugin from "next-intl/plugin"

// Idioma por pedido sin prefijo en la URL (ADR-042): i18n/request.ts lee la cabecera que fija el proxy.
const withNextIntl = createNextIntlPlugin("./i18n/request.ts")

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [{ source: "/care-sw.js", headers: [
      { key: "Content-Type", value: "application/javascript; charset=utf-8" },
      { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Service-Worker-Allowed", value: "/" },
    ] }]
  },
  images: {
    unoptimized: true,
  },
  // Care summary PDFs load vendored Twemoji images by code point at render time.
  outputFileTracingIncludes: {
    "/api/care/circles/[circleId]/summaries": ["./public/care/emoji/72x72/*.png"],
    "/api/patients/[id]/care-summaries": ["./public/care/emoji/72x72/*.png"],
  },
}

export default withNextIntl(nextConfig)
