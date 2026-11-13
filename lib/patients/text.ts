import { createTranslator } from "use-intl/core"
import patients from "@/messages/es-AR/patients.json"
import type { Messages } from "@/messages"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import { DEFAULT_TIME_ZONE, intlFallback, onIntlError } from "@/lib/i18n/messages-core"

// Texto del espacio «patients» (ADR-042): las funciones de presentación reciben el traductor y su idioma.
export type PatientsT = Translator<"patients">
export type PatientText = { t: PatientsT; locale: AppLocale }

let spanish: PatientText | undefined
/**
 * Español por defecto para quien todavía no pasa el idioma (pantallas de otros tramos). Carga solo los mensajes
 * es-AR de pacientes, no todo `@/messages`, porque estas funciones también corren en el navegador.
 */
export function spanishText(): PatientText {
  spanish ??= {
    locale: "es-AR",
    t: createTranslator({
      locale: "es-AR",
      messages: { patients } as unknown as Messages,
      namespace: "patients",
      timeZone: DEFAULT_TIME_ZONE,
      onError: onIntlError,
      getMessageFallback: intlFallback,
    }) as PatientsT,
  }
  return spanish
}
