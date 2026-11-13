import type { AppLocale } from "@/lib/i18n/config"
import es from "./es-AR"
import en from "./en-US"

// Solo para código de servidor y scripts (sin "server-only" para que load-ts.mjs pueda cargarlo). Los componentes
// cliente reciben un subconjunto por área (components/i18n/area-intl.tsx); check-i18n-hardcoded prohíbe importarlo con "use client".
export const MESSAGES: Record<AppLocale, typeof es> = { "es-AR": es, "en-US": en }
export type Messages = typeof es
export type Namespace = keyof Messages
