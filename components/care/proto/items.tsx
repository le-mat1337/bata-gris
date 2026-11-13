"use client"
import { useCallback, useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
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
// C1: la próxima fecha de un trámite vive en lib/care/hoy.ts, que también usan el inicio y «Tu día de hoy».
export { proxFecha } from "@/lib/care/hoy"
