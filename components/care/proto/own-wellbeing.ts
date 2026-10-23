"use client"
import { useEffect, useState } from "react"
import { wellbeingContextSchema, wellbeingListSchema, type WellbeingEntry } from "@/lib/care/wellbeing"

// Datos propios de la cuenta (CU-09) para «Tu espacio» del Inicio, sin puntaje (rework L7 y L8).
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
