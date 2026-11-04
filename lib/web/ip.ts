import "server-only"
import { createHash } from "node:crypto"

/**
 * Hash de la IP del visitante para el tope por IP de las consultas (fase B). Nunca se guarda la IP: SHA-256 de la
 * IP con la sal WEB_FORM_SALT. Sin sal (o sin IP) devuelve null y solo rige el tope global. Vercel reescribe
 * x-forwarded-for con la IP real del cliente; el primer valor es el del visitante.
 */
let avisado = false

export function ipHash(h: Headers): string | null {
  const salt = process.env.WEB_FORM_SALT
  if (!salt && process.env.NODE_ENV === "production" && !avisado) {
    avisado = true
    console.warn("[web] WEB_FORM_SALT no está configurada: las consultas solo tienen el tope global, sin tope por IP")
  }
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim()
  if (!salt || !ip) return null
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex")
}
