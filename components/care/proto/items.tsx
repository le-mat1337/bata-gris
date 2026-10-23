"use client"
import { useCallback, useEffect, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { circleItemsSchema, type CircleItem, type ItemKind } from "@/lib/care/quick-items"

/* Turnos, médicos y trámites sobre los ítems compartidos del círculo. Las pantallas están en
   components/care/sections/turnos.tsx (rework L7). */
export function useCircleItems(patient: CarePatientSummary | null, kind: ItemKind, enabled: boolean) {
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
      setError("No pudimos consultar. Reintentá.")
    }
  }, [base, kind])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  const write = useCallback(
    async (item: CircleItem | null, data: Record<string, unknown> | null, remove = false) => {
      if (!base) throw Error("Elegí a la persona que cuidás.")
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item?.id ?? crypto.randomUUID(), kind, expectedVersion: item?.version ?? 0, delete: remove, data: remove ? null : data }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw Error(d.error || "No pudimos guardar. Reintentá.")
      await reload()
    },
    [base, kind, reload],
  )
  return { items, error, reload, write }
}
export type CircleItemsState = ReturnType<typeof useCircleItems>

export const ESPECIALIDADES = [
  "Clínico/a general", "Cardiólogo/a", "Neurólogo/a", "Traumatólogo/a", "Oncólogo/a", "Geriatra", "Psiquiatra", "Psicólogo/a",
  "Endocrinólogo/a", "Gastroenterólogo/a", "Neumólogo/a", "Urólogo/a", "Ginecólogo/a", "Dermatólogo/a", "Oftalmólogo/a",
  "Otorrinolaringólogo/a", "Nefrólogo/a", "Hepatólogo/a", "Cirujano/a de trasplante", "Infectólogo/a", "Trabajador/a social",
  "Coordinador/a de trasplante", "Kinesiología", "Nutrición",
]
export const FREC = { unico: "Una vez", semanal: "Semanal", mensual: "Mensual", "2meses": "Cada 2 meses", "6meses": "Cada 6 meses", anual: "Anual" } as const
const FREC_DIAS: Record<string, number | null> = { unico: null, semanal: 7, mensual: 30, "2meses": 60, "6meses": 180, anual: 365 }
export const ESTUDIOS = ["Análisis de sangre", "Análisis de orina", "Ecocardiograma", "Electrocardiograma", "Radiografía", "Tomografía", "Resonancia magnética", "Ecografía abdominal", "Ecografía pelviana", "Ecografía tiroidea", "Densitometría ósea", "Colonoscopía", "Endoscopía", "Mamografía", "PAP", "Otro"]
export const INDICACIONES = [
  ["ayuno 6hs", "Ayuno de 6 horas"],
  ["ayuno 8hs", "Ayuno de 8 horas"],
  ["ayuno 12hs", "Ayuno de 12 horas"],
  ["no tomar medicación antes", "Sin medicación previa"],
  ["vejiga llena", "Vejiga llena"],
  ["otra", "Otra"],
] as const
const str = (v: unknown) => (typeof v === "string" ? v : "")
/** Próxima fecha de un trámite: la cargada o, si se repite, la última marca más su frecuencia. */
export function proxFecha(d: Record<string, unknown>) {
  const marcas = (Array.isArray(d.marcas) ? d.marcas : []) as string[]
  const dias = FREC_DIAS[str(d.frecuencia)]
  const last = [...marcas].sort().at(-1)
  if (!dias || !last) return str(d.fecha) || null
  const x = new Date(last + "T12:00:00")
  x.setDate(x.getDate() + dias)
  return x.toLocaleDateString("en-CA")
}
