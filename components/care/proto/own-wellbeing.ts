"use client"
import { useCallback, useEffect, useState } from "react"
import { wellbeingContextSchema, wellbeingListSchema, type Checkin, type WellbeingEntry } from "@/lib/care/wellbeing"

// Datos propios de la cuenta (CU-09) para «Tu espacio» del Inicio (sin puntaje desde el rework L7).
// Solo se leen; el contenido privado no se muestra en el contexto de un paciente.
export type OwnWellbeing = { today: string | null; checkins: WellbeingEntry[]; lastNote: string | null } | null
export function useOwnWellbeing(enabled: boolean) {
  const [data, setData] = useState<OwnWellbeing>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    ;(async () => {
      try {
        const ctx = wellbeingContextSchema.parse(await (await fetch("/api/care/wellbeing?view=context", { cache: "no-store" })).json())
        if (!ctx.today) {
          if (alive) setData({ today: null, checkins: [], lastNote: null })
          return
        }
        const [checks, notes] = await Promise.all([
          fetch(`/api/care/wellbeing?view=checkin&to=${ctx.today}`, { cache: "no-store" }).then((r) => r.json()),
          fetch("/api/care/wellbeing?view=note", { cache: "no-store" }).then((r) => r.json()),
        ])
        const c = wellbeingListSchema.parse(checks),
          n = wellbeingListSchema.parse(notes)
        if (alive) setData({ today: ctx.today, checkins: c.items.filter((e) => e.kind === "checkin"), lastNote: n.items[0]?.day ?? null })
      } catch {
        if (alive) setData({ today: null, checkins: [], lastNote: null })
      }
    })()
    return () => {
      alive = false
    }
  }, [enabled])
  return data
}

const SLEEP: Record<Checkin["sleep"], number> = { very_bad: 10, bad: 35, fair: 60, good: 90 }
const FEEL: Record<Checkin["feeling"], number> = { exhausted: 10, sad: 35, good: 70, very_good: 95 }
const asCheckin = (e: WellbeingEntry) => e.content as Checkin
// ciCalcularScore (9408): promedio de sueño, ánimo y momento propio declarados.
export function checkinScore(entries: WellbeingEntry[]) {
  const hist = entries.map(asCheckin)
  if (!hist.length) return null
  const sleep = Math.round(hist.reduce((a, h) => a + SLEEP[h.sleep], 0) / hist.length)
  const feel = Math.round(hist.reduce((a, h) => a + FEEL[h.feeling], 0) / hist.length)
  const own = Math.round((100 * hist.filter((h) => h.ownTime === "yes").length) / hist.length)
  return { score: Math.round((sleep + feel + own) / 3), sleep, feel, own }
}
// Notas privadas (CU-09) para «notas libres · solo para vos» del diario.
export function usePrivateNotes(enabled: boolean) {
  const [items, setItems] = useState<WellbeingEntry[] | null>(null)
  const [ctx, setCtx] = useState<{ zoneVersion: number; today: string | null; zone: string | null } | null>(null)
  const [error, setError] = useState("")
  const reload = useCallback(async () => {
    try {
      const c = wellbeingContextSchema.parse(await (await fetch("/api/care/wellbeing?view=context", { cache: "no-store" })).json())
      setCtx({ zoneVersion: c.zoneVersion, today: c.today, zone: c.zone })
      if (!c.today) {
        setItems([])
        return
      }
      const n = wellbeingListSchema.parse(await (await fetch("/api/care/wellbeing?view=note", { cache: "no-store" })).json())
      setItems(n.items)
      setError("")
    } catch {
      setError("No pudimos consultar tus notas. Reintentá.")
    }
  }, [])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  const create = useCallback(
    async (text: string, id: string = crypto.randomUUID()) => {
      if (!ctx?.today) throw Error("Elegí tu zona horaria en tu espacio antes de escribir notas.")
      const r = await fetch("/api/care/wellbeing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "note_create", operationId: crypto.randomUUID(), reviewed: true, id, expectedVersion: 0, zoneVersion: ctx.zoneVersion, referenceDay: ctx.today, text }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw Error(d.error || "No pudimos guardar la nota. Reintentá.")
      await reload()
      return id
    },
    [ctx, reload],
  )
  return { items, ctx, error, reload, create }
}
