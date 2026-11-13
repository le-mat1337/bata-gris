"use client"
import { useCallback, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { legacySpanish, type InstructionsT } from "@/lib/care/instructions"
import { circleItemsSchema, type CircleItem, type ItemKind } from "@/lib/care/quick-items"

/* Turnos, médicos y trámites sobre los ítems compartidos del círculo. Las pantallas están en
   components/care/sections/turnos.tsx (rework L7). */
export function useCircleItems(patient: CarePatientSummary | null, kind: ItemKind, enabled: boolean) {
  const t = useTranslations("careInstructions.items")
  const [items, setItems] = useState<CircleItem[] | null>(patient ? null : [])
  const [error, setError] = useState("")
  const base = patient ? `/api/care/circles/${patient.circleId}/items` : null
  const reload = useCallback(async () => {
    if (!base) return
    try {
      const r = await fetch(`${base}?kind=${kind}`, { cache: "no-store" })
      if (!r.ok) throw Error()
      setItems(circleItemsSchema.parse(await r.json()).items)
      setError("")
    } catch {
      setError(t("loadFailed"))
    }
  }, [base, kind, t])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  const write = useCallback(
    async (item: CircleItem | null, data: Record<string, unknown> | null, remove = false) => {
      if (!base) throw Error(t("choosePerson"))
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item?.id ?? crypto.randomUUID(), kind, expectedVersion: item?.version ?? 0, delete: remove, data: remove ? null : data }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw Error(d.error || t("saveFailed"))
      await reload()
    },
    [base, kind, reload, t],
  )
  return { items, error, reload, write }
}
export type CircleItemsState = ReturnType<typeof useCircleItems>

export { ESPECIALIDADES } from "@/lib/care/catalogos"
// Catálogos de trámites y estudios. Se guarda el código (frecuencia) o el valor en español (estudio, indicación
// previa); la pantalla muestra el rótulo del idioma con itemFrequencyLabel/studyLabel/indicationLabel.
// FREC e INDICACIONES conservan el rótulo en español para sections/turnos.tsx mientras no reciba `t`.
const FREC_KEYS = { unico: "once", semanal: "weekly", mensual: "monthly", "2meses": "every2Months", "6meses": "every6Months", anual: "yearly" } as const
export type ItemFrequency = keyof typeof FREC_KEYS
export const itemFrequencyLabel = (code: ItemFrequency, t: InstructionsT = legacySpanish) => t(`itemCatalogs.frequency.${FREC_KEYS[code]}`)
export const FREC = Object.fromEntries(Object.keys(FREC_KEYS).map((code) => [code, itemFrequencyLabel(code as ItemFrequency)])) as Record<ItemFrequency, string>
// C1: la próxima fecha de un trámite vive en lib/care/hoy.ts, que también usan el inicio y «Tu día de hoy».
export { proxFecha } from "@/lib/care/hoy"
const STUDY_KEYS = {
  "Análisis de sangre": "bloodTest",
  "Análisis de orina": "urineTest",
  Ecocardiograma: "echocardiogram",
  Electrocardiograma: "electrocardiogram",
  "Radiografía": "xRay",
  "Tomografía": "ctScan",
  "Resonancia magnética": "mri",
  "Ecografía abdominal": "abdominalUltrasound",
  "Ecografía pelviana": "pelvicUltrasound",
  "Ecografía tiroidea": "thyroidUltrasound",
  "Densitometría ósea": "boneDensity",
  "Colonoscopía": "colonoscopy",
  "Endoscopía": "endoscopy",
  "Mamografía": "mammogram",
  PAP: "pap",
  Otro: "other",
} as const
// Valores guardados en español (subtipo del estudio), en el orden en que se ofrecen.
export const ESTUDIOS = Object.keys(STUDY_KEYS) as (keyof typeof STUDY_KEYS)[]
export function studyLabel(value: string, t: InstructionsT = legacySpanish) {
  return Object.hasOwn(STUDY_KEYS, value) ? t(`itemCatalogs.studies.${STUDY_KEYS[value as keyof typeof STUDY_KEYS]}`) : value
}
const INDICATION_KEYS = {
  "ayuno 6hs": "fast6",
  "ayuno 8hs": "fast8",
  "ayuno 12hs": "fast12",
  "no tomar medicación antes": "noMedicationBefore",
  "vejiga llena": "fullBladder",
  otra: "other",
} as const
export type ItemIndication = keyof typeof INDICATION_KEYS
export function indicationLabel(value: string, t: InstructionsT = legacySpanish) {
  return Object.hasOwn(INDICATION_KEYS, value) ? t(`itemCatalogs.indications.${INDICATION_KEYS[value as ItemIndication]}`) : value
}
export const INDICACIONES = (Object.keys(INDICATION_KEYS) as ItemIndication[]).map((key) => [key, indicationLabel(key)] as const)
