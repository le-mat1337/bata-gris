import type es from "@/messages/es-AR"
import type { AppLocale } from "@/lib/i18n/config"

// Claves tipadas (ADR-042): una clave inexistente en español no compila. Los argumentos ICU no se tipan
// estrictamente (son miles de mensajes); los controla scripts/check-i18n-messages.mjs.
declare module "next-intl" {
  interface AppConfig {
    Locale: AppLocale
    Messages: typeof es
  }
}
declare module "use-intl" {
  interface AppConfig {
    Locale: AppLocale
    Messages: typeof es
  }
}
