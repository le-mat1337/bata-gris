"use client"
import { useState } from "react"
import { Check, CheckCircle2 } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import type { CareInstruction, InstructionsT } from "@/lib/care/instructions"
import { occasionLabel as followOccasionLabel, type Occasion } from "@/lib/care/follow-up"
import { careDateTime } from "@/lib/care/datetime"
import { formatDay } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"
import { deliveryLabel } from "@/lib/care/deliveries"
import { instructionTitle } from "../instruction-summary"
import { useToast } from "../proto/shell"
import type { FollowState, Habit } from "../proto/use-follow"
import { btnSm } from "./ui"

// Ocasiones de hoy (CU-03): cada una con su estado escrito y una confirmación que la nombra.
// «Sin registro» nunca se muestra como «no realizada»; registrar es una declaración, no una revisión médica.

export const isDone = (o: Occasion) => !o.cancelled && o.history[0]?.outcome === "done"

// Nombre del hábito en el idioma de la pantalla: una entrega profesional se nombra por su campo (careDeliveries).
export function habitName(h: Habit, records: CareInstruction[] | null, ti: InstructionsT, td: Translator<"careDeliveries">) {
  const r = records?.find((x) => x.id === h.schedule.instructionId)
  if (!r) return h.schedule.name
  if (r.current.professionalSource) return r.current.content.receivedText ?? deliveryLabel(td, r.current.professionalSource.field)
  return r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content, ti)) : instructionTitle(r.current.content, ti)
}

// La organización diaria guarda su única ocasión con el rótulo «Diaria» (use-follow.ts): el valor guardado no cambia;
// se muestra con el texto del idioma. «Ocasión N» y «Condición informada» se muestran como en el seguimiento
// (occasionLabel de lib/care/follow-up); los rótulos que escribe la familia, tal cual.
export const slotLabel = (label: string, t: Translator<"careToday">, ti: InstructionsT) =>
  label === "Diaria" ? t("occasion.daily") : followOccasionLabel(label, ti)

// La organización diaria sin hora tiene una sola ocasión, «Diaria»: se lee como «Todo el día».
export function occasionLabel(o: Pick<Occasion, "at" | "label">, t: Translator<"careToday">, ti: InstructionsT) {
  return !o.at && o.label === "Diaria" ? t("occasion.allDay") : slotLabel(o.label, t, ti)
}

const time = (o: Occasion, zone: string, locale: string) => (o.at ? careDateTime(o.at, zone, locale).split(/,\s*/).pop() : null)

export function OccasionRow({ habit, occasion, name, follow, enabled, big = false, named = true }: { habit: Habit; occasion: Occasion; name: string; follow: FollowState; enabled: boolean; big?: boolean; named?: boolean }) {
  const t = useTranslations("careToday")
  const ti = useTranslations("careInstructions")
  const locale = useLocale()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const done = isDone(occasion)
  const zone = habit.schedule.config.zone
  const last = occasion.history[0]
  const label = occasionLabel(occasion, t, ti)
  const when = [label, time(occasion, zone, locale)].filter(Boolean).join(" · ")
  async function run(outcome: "done" | null) {
    setBusy(true)
    try {
      await follow.declare(habit, occasion, outcome)
      toast(outcome ? t("occasion.logged", { name, label }) : t("occasion.unlogged"))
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
              {t("occasion.loggedBy", { name: last.name.split(/\s+/)[0], time: careDateTime(last.recordedAt, zone, locale).split(/,\s*/).pop() ?? "" })}
            </p>
          ) : (
            <p className="text-[0.9375rem] text-care-muted">{t("occasion.notLogged")}</p>
          )}
        </div>
        {done ? (
          <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={!enabled || busy} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {t("occasion.remove")}
          </button>
        ) : (
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!enabled || busy} aria-expanded={open} aria-label={t("occasion.logFor", { name, label })} onClick={() => setOpen((v) => !v)}>
            <Check className="h-5 w-5" aria-hidden="true" />
            {t("occasion.log")}
          </button>
        )}
      </div>
      {open && (
        <div role="group" aria-label={done ? t("occasion.removeLog") : t("occasion.confirmLog")} className="mt-3 space-y-3 rounded-2xl bg-care-purple-soft p-4">
          <p className="text-[0.9375rem]">
            {done ? t("occasion.removeQuestion", { name, label }) : t("occasion.logQuestion", { name, label, date: formatDay(locale, occasion.date) })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void run(done ? null : "done")}>
              {busy ? t("occasion.saving") : done ? t("occasion.removeLog") : t("occasion.confirmLog")}
            </button>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setOpen(false)}>
              {t("occasion.cancel")}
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
