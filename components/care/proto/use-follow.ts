"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CareInstruction } from "@/lib/care/instructions"
import { z } from "zod"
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
// Las cifras cuentan declaraciones registradas, no adherencia: la falta de registro no es incumplimiento
// (CU-03). «streak» son días seguidos en los que todas las ocasiones tienen «Realizada» declarada.
export type Habit = {
  schedule: Schedule
  occasions: Occasion[]
  today: Occasion[]
  doneToday: boolean
  next: Occasion | null
  streak: number
  done: number
  applicable: number
  week: { day: string; done: boolean; today: boolean }[]
}
const WINDOW = 30
// Vista previa del servidor: siete días desde el inicio; «anomaly» marca horas ambiguas o inexistentes.
const previewSchema = z.array(z.object({ date: z.string(), label: z.string(), at: z.string().nullable(), anomaly: z.boolean() }).passthrough())
export type PreviewOccasion = z.infer<typeof previewSchema>[number]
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
// Zona del dispositivo: solo para datos propios de la cuenta (bienestar), no para organizaciones compartidas.
export const deviceZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Argentina/Buenos_Aires"
  } catch {
    return "America/Argentina/Buenos_Aires"
  }
}
// Zona compartida por defecto de una organización nueva, la misma del formulario completo. Nunca la del
// dispositivo: quien organiza puede estar en otra zona que el paciente.
export const DEFAULT_FOLLOW_ZONE = "America/Argentina/Tucuman"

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
    done: doneCount,
    applicable: applicable.length,
    week: Array.from({ length: 7 }, (_, i) => {
      const day = shiftDay(todayDay, i - 6)
      return { day, done: dayDone(day), today: day === todayDay }
    }),
  }
}

export function useFollow(patient: CarePatientSummary, enabled: boolean, onDenied: () => void) {
  const t = useTranslations("careFollowUp")
  const tc = useTranslations("common.errors")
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
        throw Error(tc("accessUnavailable"))
      }
      if (!res.ok) throw Error(t("errors.readFailed"))
      return res.json()
    },
    [base, onDenied, t, tc],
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
      if (alive.current && seq === sequence.current) setError((e as Error).message || t("errors.readFailed"))
      return null
    }
  }, [get, t])
  useEffect(() => {
    if (!enabled) return
    const timer = setTimeout(() => void reload(), 0)
    return () => clearTimeout(timer)
  }, [reload, enabled])
  const post = useCallback(
    async (command: FollowCommand) => {
      if (!allowed.current) throw Error(t("hook.waitAccess"))
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      })
      if (res.status === 401 || res.status === 404) {
        onDenied()
        throw Error(tc("accessUnavailable"))
      }
      const data = await res.json()
      if (!res.ok) throw Error(data.error || t("hook.saveFailed"))
      return followReceiptSchema.parse(data)
    },
    [base, onDenied, t, tc],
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
  // «Convertir en checklist diario»: organización diaria con una ocasión sin hora desde hoy, en la zona
  // que la persona confirmó después de ver la vista previa.
  const daily = useCallback(
    (instruction: CareInstruction, zone: string): FollowCommand => ({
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
        // Rótulo guardado en español; se muestra con occasionLabel() en el idioma de cada pantalla.
        slots: [{ label: "Diaria", time: null }],
        weekdays: [],
        hours: null,
        anchor: null,
      },
    }),
    [schedules],
  )
  const previewDaily = useCallback(
    async (instruction: CareInstruction, zone: string) => {
      if (!allowed.current) throw Error(t("hook.waitAccess"))
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...daily(instruction, zone), action: "preview" }),
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      })
      if (res.status === 401 || res.status === 404) {
        onDenied()
        throw Error(tc("accessUnavailable"))
      }
      const data = await res.json()
      if (!res.ok) throw Error(data.error || t("hook.previewFailed"))
      return previewSchema.parse(data.occasions)
    },
    [base, daily, onDenied, t, tc],
  )
  const activateDaily = useCallback((instruction: CareInstruction, zone: string) => post(daily(instruction, zone)), [post, daily])
  return { habits, schedules, error, reload, declare, previewDaily, activateDaily }
}
export type FollowState = ReturnType<typeof useFollow>
