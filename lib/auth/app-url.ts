import "server-only"

import { headers } from "next/headers"

/**
 * URL absoluta de la app para enlaces de un solo uso y redirecciones de OAuth. Con `APP_URL`
 * (producción: https://batagris.vercel.app) el origen es fijo y un encabezado Host falso no puede
 * meter otro dominio en un mail de recuperación. Sin ella (local y previews) usa el host de la
 * solicitud, como hacía el panel /admin.
 */
export async function appUrl(path: string): Promise<string> {
  const fixed = process.env.APP_URL?.replace(/\/+$/, "")
  if (fixed) return `${fixed}${path}`
  const h = await headers()
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https")
  return `${proto}://${host}${path}`
}
