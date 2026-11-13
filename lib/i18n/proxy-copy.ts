import type { AppLocale } from "./config"

// Textos que responde el propio proxy, antes de que exista una página que los traduzca con next-intl.
const COPY = {
  "es-AR": {
    sessionUnverified: "No pudimos comprobar la sesión. Reintentá.",
    unavailable: "No disponible",
    unauthenticated: "No autenticado",
    accountUnverified: "No pudimos comprobar tu cuenta. Reintentá.",
  },
  "en-US": {
    sessionUnverified: "We couldn't verify your session. Please try again.",
    unavailable: "Not available",
    unauthenticated: "Not signed in",
    accountUnverified: "We couldn't verify your account. Please try again.",
  },
} satisfies Record<AppLocale, Record<string, string>>

export const proxyCopy = (locale: AppLocale) => COPY[locale]
