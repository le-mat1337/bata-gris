"use client"
import { useCallback } from "react"
import { useLocale, useTranslations } from "next-intl"
import { friendlyKey } from "@/lib/patients/registration"
import type { PatientText } from "@/lib/patients/text"

/** Traductor de pacientes y su idioma, para las funciones de presentación de lib/ (ADR-042). */
export function usePatientText(): PatientText {
  return { t: useTranslations("patients"), locale: useLocale() }
}

const KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_]+)+$/
/**
 * Texto de un error de campo: las claves de validación se dicen con los rótulos actuales del formulario y se
 * traducen; un texto que ya viene traducido (respuesta de la API) o de otra pantalla se muestra tal cual.
 */
export function useIssueText() {
  const t = useTranslations()
  return useCallback((message: string) => {
    const key = friendlyKey(message)
    return KEY.test(key) ? t(key as Parameters<typeof t>[0]) : key
  }, [t])
}
