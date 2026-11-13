import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"
import { formatDateTime } from "@/lib/i18n/format"

// Formatos de los mails y del enlace para compartir (components/admin/share-link.tsx). Sin mensajes: este módulo
// puede ir al navegador sin arrastrar los textos de la plataforma. lib/mail/templates.ts los reexporta.
const HOSPITAL_ZONE = "America/Argentina/Tucuman"

/** «16 de noviembre» (es-AR) o «November 16» (en-US) en la zona del hospital. */
export function expiryDay(iso: string, locale: AppLocale = DEFAULT_LOCALE) {
  return formatDateTime(locale, iso, { timeZone: HOSPITAL_ZONE, day: "numeric", month: "long" })
}

/** Primer nombre sin título («Dra. Lucía Pérez», «Dr. John Smith» → «Lucía», «John»). */
export const firstName = (name: string) => name.replace(/^(Dr|Dra)\.?\s+/i, "").trim().split(/\s+/)[0] || name
