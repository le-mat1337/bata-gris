import type { AppLocale } from "@/lib/i18n/config"

// Manifiestos de la PWA por idioma (ADR-042). Mismo `id`, `start_url` y `scope` en los dos: es la misma app
// instalada; solo cambian la descripción y `lang`.
const FILES = {
  care: { "es-AR": "/care.webmanifest", "en-US": "/care.en.webmanifest" },
  medico: { "es-AR": "/medico.webmanifest", "en-US": "/medico.en.webmanifest" },
} as const

export const manifestFor = (app: keyof typeof FILES, locale: AppLocale) => FILES[app][locale]
