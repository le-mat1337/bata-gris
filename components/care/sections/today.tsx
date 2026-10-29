"use client"
import { useState } from "react"
import { Check, CheckCircle2 } from "lucide-react"
import type { CareInstruction } from "@/lib/care/instructions"
import type { Occasion } from "@/lib/care/follow-up"
import { careDate, careDateTime } from "@/lib/care/datetime"
import { deliveryLabels } from "@/lib/care/deliveries"
import { instructionTitle } from "../instruction-summary"
import { useToast } from "../proto/shell"
import type { FollowState, Habit } from "../proto/use-follow"
import { btnSm } from "./ui"

// Ocasiones de hoy (CU-03): cada una con su estado escrito y una confirmación que la nombra.
// «Sin registro» nunca se muestra como «no realizada»; registrar es una declaración, no una revisión médica.

export const isDone = (o: Occasion) => !o.cancelled && o.history[0]?.outcome === "done"

export function habitName(h: Habit, records: CareInstruction[] | null) {
  const r = records?.find((x) => x.id === h.schedule.instructionId)
  if (!r) return h.schedule.name
  if (r.current.professionalSource) return r.current.content.receivedText ?? deliveryLabels[r.current.professionalSource.field]
  return r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content)) : instructionTitle(r.current.content)
}

// La organización diaria sin hora tiene una sola ocasión, «Diaria»: se lee como «Todo el día».
export const occasionLabel = (o: Pick<Occasion, "at" | "label">) => (!o.at && o.label === "Diaria" ? "Todo el día" : o.label)

const time = (o: Occasion, zone: string) => (o.at ? careDateTime(o.at, zone).split(/,\s*/).pop() : null)

export function OccasionRow({ habit, occasion, name, follow, enabled, big = false, named = true }: { habit: Habit; occasion: Occasion; name: string; follow: FollowState; enabled: boolean; big?: boolean; named?: boolean }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const done = isDone(occasion)
  const zone = habit.schedule.config.zone
  const last = occasion.history[0]
  const label = occasionLabel(occasion)
  const when = [label, time(occasion, zone)].filter(Boolean).join(" · ")
  async function run(outcome: "done" | null) {
    setBusy(true)
    try {
      await follow.declare(habit, occasion, outcome)
      toast(outcome ? `Registrado: ${name} · ${label}` : "Registro de hoy retirado")
      await follow.reload()
      setOpen(false)
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {/* Dentro de la tarjeta del hábito el nombre ya es el título: la ocasión encabeza la fila. */}
          {named ? (
            <>
              <p className={big ? "text-[1.125rem]" : "font-medium"}>{name}</p>
              <p className="text-[0.9375rem] text-care-muted">{when}</p>
            </>
          ) : (
            <p className="font-medium">{when}</p>
          )}
          {done && last ? (
            <p className="flex items-center gap-1.5 text-[0.9375rem] text-care-green-ink">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Registrado por {last.name.split(/\s+/)[0]} a las {careDateTime(last.recordedAt, zone).split(/,\s*/).pop()}
            </p>
          ) : (
            <p className="text-[0.9375rem] text-care-muted">Sin registro</p>
          )}
        </div>
        {done ? (
          <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={!enabled || busy} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            Retirar
          </button>
        ) : (
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled || busy} aria-expanded={open} aria-label={`Registrar ${name} · ${label}`} onClick={() => setOpen((v) => !v)}>
            <Check className="h-5 w-5" aria-hidden="true" />
            Registrar
          </button>
        )}
      </div>
      {open && (
        <div role="group" aria-label={done ? "Retirar registro" : "Confirmar registro"} className="mt-3 space-y-3 rounded-2xl bg-care-purple-soft p-4">
          <p className="text-[0.9375rem]">
            {done
              ? `¿Retirar el registro de «${name} · ${label}»? La historia se conserva.`
              : `¿Registrar «${name} · ${label}» de hoy (${careDate(occasion.date)}) como hecho? Es una declaración: no reemplaza una revisión médica.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void run(done ? null : "done")}>
              {busy ? "Guardando…" : done ? "Retirar registro" : "Confirmar registro"}
            </button>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setOpen(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

/** Ocasiones de hoy de todos los seguimientos, en orden de hora. */
export function todayItems(habits: Habit[] | null) {
  return (habits ?? [])
    .flatMap((h) => h.today.map((o) => ({ habit: h, occasion: o })))
    .sort((a, b) => (a.occasion.at ?? "9").localeCompare(b.occasion.at ?? "9") || a.occasion.label.localeCompare(b.occasion.label))
}

/** Ocasiones de los últimos siete días con su registro (para «Esta semana»), sin porcentajes ni rachas. */
export function weekOf(habit: Habit) {
  const days = habit.week.map((d) => d.day)
  const items = habit.occasions.filter((o) => !o.cancelled && days.includes(o.date))
  return {
    done: items.filter(isDone).length,
    total: items.length,
    days: habit.week.map((d) => {
      const list = items.filter((o) => o.date === d.day)
      return { day: d.day, today: d.today, total: list.length, done: list.filter(isDone).length }
    }),
  }
}
