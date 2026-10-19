"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CareInstruction } from "@/lib/care/instructions"
import {
  dayInZone,
  followListSchema,
  followReadSchema,
  followReceiptSchema,
  shiftDay,
  type FollowCommand,
  type Occasion,
  type Schedule,
} from "@/lib/care/follow-up"

// Hábitos del prototipo (renderHabitos 8762) sobre las organizaciones de CU-03.
// «Realizada» y «racha» solo cuentan declaraciones explícitas: la falta de registro no es incumplimiento.
export type Habit = {
  schedule: Schedule
  occasions: Occasion[]
  today: Occasion[]
  doneToday: boolean
  next: Occasion | null
  streak: number
  adherence: number
  done: number
  applicable: number
  week: { day: string; done: boolean; today: boolean }[]
}
const WINDOW = 30
const blank = (): Omit<FollowCommand, "action"> => ({
  operationId: crypto.randomUUID(),
  scheduleId: crypto.randomUUID(),
  instructionId: crypto.randomUUID(),
  sourceVersion: 1,
  expectedVersion: 0,
  reviewed: true,
  config: null,
  key: null,
  outcome: null,
  precision: null,
  date: null,
  at: null,
  note: null,
})
export const deviceZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Argentina/Buenos_Aires"
  } catch {
    return "America/Argentina/Buenos_Aires"
  }
}

function summarize(schedule: Schedule, occasions: Occasion[]): Habit {
  const zone = schedule.config.zone
  const todayDay = dayInZone(zone)
  const done = (o: Occasion) => !o.cancelled && o.history[0]?.outcome === "done"
  const today = occasions.filter((o) => o.date === todayDay && !o.cancelled)
  const applicable = occasions.filter((o) => !o.cancelled && o.date <= todayDay)
  const doneCount = applicable.filter(done).length
  const byDay = new Map<string, Occasion[]>()
  for (const o of applicable) byDay.set(o.date, [...(byDay.get(o.date) ?? []), o])
  const dayDone = (d: string) => {
    const list = byDay.get(d) ?? []
    return list.length > 0 && list.every(done)
  }
  let streak = 0
  for (let d = dayDone(todayDay) ? todayDay : shiftDay(todayDay, -1); dayDone(d); d = shiftDay(d, -1)) streak++
  return {
    schedule,
    occasions,
    today,
    doneToday: today.length > 0 && today.every(done),
    next: today.find((o) => !done(o)) ?? null,
    streak,
    adherence: applicable.length ? Math.round((100 * doneCount) / applicable.length) : 0,
    done: doneCount,
    applicable: applicable.length,
    week: Array.from({ length: 7 }, (_, i) => {
      const day = shiftDay(todayDay, i - 6)
      return { day, done: dayDone(day), today: day === todayDay }
    }),
  }
}

export function useFollow(patient: CarePatientSummary, enabled: boolean, onDenied: () => void) {
  const [habits, setHabits] = useState<Habit[] | null>(null)
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [error, setError] = useState("")
  const allowed = useRef(enabled),
    alive = useRef(true),
    sequence = useRef(0)
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const base = `/api/care/circles/${patient.circleId}/follow-up`
  const get = useCallback(
    async (query: string) => {
      const res = await fetch(base + query, { cache: "no-store", signal: AbortSignal.timeout(15000) })
      if (res.status === 401 || res.status === 404) {
        onDenied()
        throw Error("Acceso no disponible")
      }
      if (!res.ok) throw Error("No pudimos consultar el seguimiento.")
      return res.json()
    },
    [base, onDenied],
  )
  const reload = useCallback(async (): Promise<Habit[] | null> => {
    if (!allowed.current) return null
    const seq = ++sequence.current
    setError("")
    try {
      const all: Schedule[] = []
      let cursor: string | null = null
      do {
        const page = followListSchema.parse(await get(cursor ? `?cursor=${cursor}` : ""))
        all.push(...page.schedules)
        cursor = page.next
      } while (cursor)
      const open = all.filter((s) => !s.closedAt && ["daily", "weekly", "once", "interval"].includes(s.config.mode))
      const read = await Promise.all(
        open.map(async (s) => {
          const to = dayInZone(s.config.zone)
          const data = followReadSchema.parse(await get(`?schedule=${s.id}&from=${shiftDay(to, 1 - WINDOW)}&to=${to}`))
          return summarize(s, data.occasions)
        }),
      )
      if (alive.current && seq === sequence.current) {
        setSchedules(all)
        setHabits(read)
      }
      return read
    } catch (e) {
      if (alive.current && seq === sequence.current) setError((e as Error).message || "No pudimos consultar el seguimiento.")
      return null
    }
  }, [get])
  useEffect(() => {
    if (!enabled) return
    const timer = setTimeout(() => void reload(), 0)
    return () => clearTimeout(timer)
  }, [reload, enabled])
  const post = useCallback(
    async (command: FollowCommand) => {
      if (!allowed.current) throw Error("Esperá a que se compruebe el acceso.")
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      })
      if (res.status === 401 || res.status === 404) {
        onDenied()
        throw Error("Acceso no disponible")
      }
      const data = await res.json()
      if (!res.ok) throw Error(data.error || "No pudimos guardar. Reintentá.")
      return followReceiptSchema.parse(data)
    },
    [base, onDenied],
  )
  // Declaración explícita de la ocasión de hoy (precisión «día»), con su versión esperada.
  const declare = useCallback(
    (habit: Habit, occasion: Occasion, outcome: "done" | null) =>
      post({
        ...blank(),
        action: "record",
        scheduleId: habit.schedule.id,
        instructionId: habit.schedule.instructionId,
        sourceVersion: habit.schedule.sourceVersion,
        key: occasion.key,
        expectedVersion: occasion.version,
        outcome,
        precision: outcome ? "day" : null,
        date: outcome ? occasion.date : null,
      }),
    [post],
  )
  // «Convertir en checklist diario»: organización diaria con una ocasión sin hora desde hoy.
  const activateDaily = useCallback(
    (instruction: CareInstruction) => {
      const zone = deviceZone()
      return post({
        ...blank(),
        action: "activate",
        instructionId: instruction.id,
        sourceVersion: instruction.current.version,
        expectedVersion: schedules.filter((s) => s.instructionId === instruction.id).length,
        config: {
          zone,
          start: dayInZone(zone),
          end: instruction.current.content.medication?.endDate ?? null,
          mode: "daily",
          slots: [{ label: "Diaria", time: null }],
          weekdays: [],
          hours: null,
          anchor: null,
        },
      })
    },
    [post, schedules],
  )
  return { habits, schedules, error, reload, declare, activateDaily }
}
export type FollowState = ReturnType<typeof useFollow>
