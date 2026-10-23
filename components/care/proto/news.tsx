"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { newsDetailSchema, newsListSchema, type CareNews, type NewsCommand } from "@/lib/care/news"
import { CareRequestError, useCareIO } from "../use-care-io"

/* Novedades de CU-04: lectura y comandos. La presentación vive en sections/diario y sections/observations. */
export function useNews(patient: CarePatientSummary, enabled: boolean, onDenied: () => void, query = "") {
  const io = useCareIO(`/api/care/circles/${patient.circleId}`, enabled, onDenied)
  const [items, setItems] = useState<CareNews[] | null>(null)
  const [error, setError] = useState("")
  const epoch = useRef(0)
  const reload = useCallback(async () => {
    const token = ++epoch.current
    try {
      const all: CareNews[] = []
      let cursor: string | null = null
      do {
        const page = newsListSchema.parse(await io(`/news?${query}${cursor ? `${query ? "&" : ""}cursor=${cursor}` : ""}`))
        all.push(...page.items)
        cursor = page.next
      } while (cursor && all.length < 200)
      if (token === epoch.current) {
        setItems(all)
        setError("")
      }
    } catch (e) {
      if (token === epoch.current && !(e instanceof CareRequestError && e.status === 0)) setError((e as Error).message || "No pudimos consultar.")
    }
  }, [io, query])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(() => reload())
  }, [enabled, reload])
  const send = useCallback((command: NewsCommand) => io("/news", command), [io])
  const read = useCallback(async (id: string) => newsDetailSchema.parse(await io(`/news?id=${id}`)), [io])
  return { items, error, reload, send, read }
}
export type NewsState = ReturnType<typeof useNews>

// fechaTxt del prototipo: «hoy 08:15», «ayer 13:00», «lun 10:00».
export function whenText(n: CareNews) {
  const c = n.current.content
  if (c.precision === "day" && c.date) {
    const d = new Date(c.date + "T12:00:00")
    return relativeDay(d)
  }
  const at = new Date(c.precision === "instant" && c.at ? c.at : n.creator.at)
  const hm = at.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })
  return `${relativeDay(at)} ${hm}`
}
function relativeDay(d: Date) {
  const today = new Date()
  const key = (x: Date) => x.toLocaleDateString("en-CA")
  const y = new Date(today)
  y.setDate(today.getDate() - 1)
  if (key(d) === key(today)) return "hoy"
  if (key(d) === key(y)) return "ayer"
  const diff = (today.getTime() - d.getTime()) / 86400000
  if (diff < 7 && diff > 0) return d.toLocaleDateString("es-AR", { weekday: "short" }).replace(".", "")
  return d.toLocaleDateString("es-AR", { day: "numeric", month: "short" }).replace(".", "")
}
