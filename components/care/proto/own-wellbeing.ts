"use client"
import { useCallback, useEffect, useState } from "react"
import { wellbeingContextSchema, wellbeingListSchema, type Checkin, type WellbeingEntry } from "@/lib/care/wellbeing"

// Datos propios de la cuenta (CU-09) para el score y «tu bienestar» de Inicio.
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
// renderResumenBienestarInicio (9302).
export function wellbeingSummary(entries: WellbeingEntry[]) {
  const sorted = [...entries].sort((a, b) => a.day.localeCompare(b.day))
  const s = checkinScore(sorted)
  if (!s) return { score: "—", title: "Todavía sin datos", sub: "Hacé tu primer check-in para empezar a ver esto" }
  let racha = 0
  for (let i = sorted.length - 1; i >= 0; i--) {
    const sl = asCheckin(sorted[i]).sleep
    if (sl === "bad" || sl === "very_bad") racha++
    else break
  }
  return {
    score: String(s.score),
    title: s.score < 40 ? "Necesita atención esta semana" : s.score < 70 ? "Moderado esta semana" : "Bien esta semana",
    sub:
      racha >= 2
        ? `Llevás ${racha} días seguidos durmiendo mal`
        : s.feel < 40
          ? "Tu ánimo estuvo bajo esta semana"
          : s.own < 30
            ? "Casi no tuviste tiempo para vos"
            : "Seguís sosteniendo tu propio cuidado",
  }
}
const daysSince = (day: string | null, today: string | null) =>
  day && today ? Math.floor((Date.parse(today + "T12:00:00Z") - Date.parse(day + "T12:00:00Z")) / 86400000) : null
// cuidadorScoreCalcular (6203): perfil, cómo te sentís, diario y gastos; cada uno vale 25.
export function caregiverScore(own: OwnWellbeing, hasPatients: boolean, hasName: boolean) {
  const lastCheck = own?.checkins.map((e) => e.day).sort().at(-1) ?? null
  const dc = daysSince(lastCheck, own?.today ?? null)
  const dd = daysSince(own?.lastNote ?? null, own?.today ?? null)
  const parts = [
    { key: "perfil", pts: (hasPatients ? 13 : 0) + (hasName ? 12 : 0), dias: null as number | null },
    { key: "bienestar", pts: dc === null ? 0 : dc <= 1 ? 25 : dc <= 3 ? 18 : dc <= 7 ? 10 : 3, dias: dc },
    { key: "diario", pts: dd === null ? 0 : dd <= 2 ? 25 : dd <= 7 ? 15 : dd <= 14 ? 8 : 2, dias: dd },
    { key: "gastos", pts: 0, dias: null as number | null },
  ]
  const score = parts.reduce((a, p) => a + p.pts, 0)
  const peor = [...parts].sort((a, b) => a.pts - b.pts)[0]
  const nudge =
    peor.key === "bienestar"
      ? peor.dias === null
        ? "Todavía no contaste cómo te sentís — arrancá cuando quieras."
        : peor.dias <= 1
          ? null
          : `Hace ${peor.dias} día${peor.dias === 1 ? "" : "s"} que no contás cómo te sentís.`
      : peor.key === "diario"
        ? peor.dias === null
          ? "Todavía no escribiste nada en tu diario."
          : peor.dias <= 2
            ? null
            : `Hace ${peor.dias} días que no escribís en tu diario.`
        : peor.key === "gastos"
          ? "Todavía no cargaste ningún gasto."
          : peor.pts < 25
            ? "Te falta terminar de completar tu perfil."
            : null
  const href = { perfil: "/cuidado/perfil", bienestar: "/cuidado/bienestar", diario: "/cuidado/bienestar#notas", gastos: "/cuidado/gastos" }[peor.key]
  return { score, nudge, href, color: score >= 75 ? "#3CA0A0" : score >= 40 ? "#e0a94a" : "#C4537E" }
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
