"use client"
import { Check, LogIn, Plus, PlayCircle, Users } from "lucide-react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import type { Appointment } from "@/lib/scheduling/contracts"
import { withReturnTo } from "@/lib/ui-back"
import { cn } from "@/lib/utils"
import { AppointmentTag } from "./appointment-state"
import { displayTime } from "./schedule-utils"

const FINISHED = ["attended", "absent", "left"]
// Filtros y grupos por código; la etiqueta sale de schedule.reception.groups.
type Group = "all" | "scheduled" | "waiting" | "in_progress" | "finished" | "cancelled"
const FILTERS: [Group, (a: Appointment) => boolean][] = [
  ["all", (a) => a.state !== "cancelled"],
  ["scheduled", (a) => a.state === "scheduled"],
  ["waiting", (a) => a.state === "waiting"],
  ["in_progress", (a) => a.state === "in_progress"],
  ["finished", (a) => FINISHED.includes(a.state)],
  ["cancelled", (a) => a.state === "cancelled"],
]
const GROUPS: [Group, string[]][] = [
  ["in_progress", ["in_progress"]],
  ["waiting", ["waiting"]],
  ["scheduled", ["scheduled"]],
  ["finished", FINISHED],
  ["cancelled", ["cancelled"]],
]

/** Recepción del día (rework L4): agrupada por estado, con la acción frecuente en la fila. */
export function Reception({
  appointments,
  loaded,
  filter,
  onFilter,
  zone,
  today,
  doctor,
  disabled,
  onWalkIn,
  onOpen,
  onState,
}: {
  appointments: Appointment[]
  loaded: boolean
  filter: string
  onFilter: (filter: string) => void
  zone: string
  today: string
  doctor: boolean
  disabled: boolean
  onWalkIn: () => void
  onOpen: (a: Appointment) => void
  onState: (a: Appointment, state: string) => void
}) {
  const t = useTranslations("schedule")
  const locale = useLocale()
  const sr = { sr: (chunks: React.ReactNode) => <span className="sr-only">{chunks}</span> }
  const test = FILTERS.find(([key]) => key === filter)?.[1] ?? FILTERS[0][1]
  const shown = appointments.filter(test)
  const order = (a: Appointment, b: Appointment) =>
    a.state === "waiting" ? (a.arrived_at ?? "").localeCompare(b.arrived_at ?? "") : (a.starts_at ?? "").localeCompare(b.starts_at ?? "")
  const action = (a: Appointment) => {
    const isToday = a.service_day === today
    if (a.state === "scheduled" && isToday)
      return (
        <Button variant="secondary" disabled={disabled} onClick={() => onState(a, "waiting")}>
          <LogIn aria-hidden="true" />
          {t.rich("reception.checkIn", { name: a.patient_name, ...sr })}
        </Button>
      )
    if (a.state === "waiting" && doctor && isToday)
      return (
        <Button variant="secondary" disabled={disabled} onClick={() => onState(a, "in_progress")}>
          <PlayCircle aria-hidden="true" />
          {t.rich("reception.startVisit", { name: a.patient_name, ...sr })}
        </Button>
      )
    if (a.state === "in_progress" && doctor && a.consultation_id)
      return (
        <Button asChild variant="secondary">
          <Link href={withReturnTo(`/consultations/${a.consultation_id}`, "/schedule?tab=reception")}>
            {t.rich("reception.openConsultation", { name: a.patient_name, ...sr })}
          </Link>
        </Button>
      )
    return null
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={t("reception.status")} className="flex flex-wrap gap-2">
          {FILTERS.map(([key, match]) => {
            const on = filter === key
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => onFilter(key)}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-body-sm font-semibold",
                  on ? "border-brand bg-brand-soft text-brand-ink" : "border-line-strong bg-surface hover:bg-surface-muted",
                )}
              >
                {on && <Check className="size-4" aria-hidden="true" />}
                {t("reception.groups", { group: key })}
                <span className="tabular-nums text-ink-muted">{appointments.filter(match).length}</span>
              </button>
            )
          })}
        </div>
        <Button variant="outline" disabled={disabled} onClick={onWalkIn}>
          <Plus aria-hidden="true" />
          {t("walkIn")}
        </Button>
      </div>
      <p className="text-body-sm text-ink-muted">{t("reception.intro")}</p>
      {!shown.length ? (
        <EmptyState
          icon={<Users />}
          title={loaded ? t("reception.empty") : t("reception.loading")}
        />
      ) : (
        GROUPS.map(([group, states], index) => {
          const rows = shown.filter((a) => states.includes(a.state)).sort(order)
          if (!rows.length) return null
          return (
            <section key={group} aria-labelledby={`recepcion-${index}`} className="space-y-2">
              <h3 id={`recepcion-${index}`} className="flex items-center gap-2 text-block">
                {t("reception.groups", { group })}
                <span className="text-body-sm font-normal tabular-nums text-ink-muted">{rows.length}</span>
              </h3>
              <ul className="divide-y divide-line rounded-card border border-line bg-surface">
                {rows.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 sm:flex-nowrap">
                    <span className="w-20 shrink-0 text-body font-semibold tabular-nums">
                      {a.starts_at ? displayTime(a.starts_at, zone, locale) : t("noAppointment")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-body font-semibold">{a.patient_name}</p>
                      <p className="text-body-sm text-ink-muted">
                        {a.doctor_name}
                        {a.room ? ` · ${a.room}` : ""}
                        {a.state === "waiting" && a.arrived_at ? ` · ${t("reception.arrived", { time: displayTime(a.arrived_at, zone, locale) })}` : ""}
                      </p>
                    </div>
                    <AppointmentTag state={a.state} />
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
                      {action(a)}
                      <Button variant="ghost" tone="brand" onClick={() => onOpen(a)}>
                        {t.rich("reception.view", { name: a.patient_name, ...sr })}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )
        })
      )}
    </div>
  )
}
