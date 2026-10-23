"use client"
import { Check, LogIn, Plus, PlayCircle, Users } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import type { Appointment } from "@/lib/scheduling/contracts"
import { withReturnTo } from "@/lib/ui-back"
import { cn } from "@/lib/utils"
import { AppointmentTag } from "./appointment-state"
import { localTime } from "./schedule-utils"

const FINISHED = ["attended", "absent", "left"]
const FILTERS: [string, string, (a: Appointment) => boolean][] = [
  ["all", "Todos", (a) => a.state !== "cancelled"],
  ["scheduled", "Por llegar", (a) => a.state === "scheduled"],
  ["waiting", "En espera", (a) => a.state === "waiting"],
  ["in_progress", "En atención", (a) => a.state === "in_progress"],
  ["finished", "Terminados", (a) => FINISHED.includes(a.state)],
  ["cancelled", "Cancelados", (a) => a.state === "cancelled"],
]
const GROUPS: [string, string[]][] = [
  ["En atención", ["in_progress"]],
  ["En espera", ["waiting"]],
  ["Por llegar", ["scheduled"]],
  ["Terminados", FINISHED],
  ["Cancelados", ["cancelled"]],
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
  const test = FILTERS.find(([key]) => key === filter)?.[2] ?? FILTERS[0][2]
  const shown = appointments.filter(test)
  const order = (a: Appointment, b: Appointment) =>
    a.state === "waiting" ? (a.arrived_at ?? "").localeCompare(b.arrived_at ?? "") : (a.starts_at ?? "").localeCompare(b.starts_at ?? "")
  const action = (a: Appointment) => {
    const isToday = a.service_day === today
    if (a.state === "scheduled" && isToday)
      return (
        <Button variant="secondary" disabled={disabled} onClick={() => onState(a, "waiting")}>
          <LogIn aria-hidden="true" />
          Registrar llegada<span className="sr-only"> de {a.patient_name}</span>
        </Button>
      )
    if (a.state === "waiting" && doctor && isToday)
      return (
        <Button variant="secondary" disabled={disabled} onClick={() => onState(a, "in_progress")}>
          <PlayCircle aria-hidden="true" />
          Iniciar atención<span className="sr-only"> de {a.patient_name}</span>
        </Button>
      )
    if (a.state === "in_progress" && doctor && a.consultation_id)
      return (
        <Button asChild variant="secondary">
          <Link href={withReturnTo(`/consultations/${a.consultation_id}`, "/schedule?tab=reception")}>
            Abrir consulta<span className="sr-only"> de {a.patient_name}</span>
          </Link>
        </Button>
      )
    return null
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Estado" className="flex flex-wrap gap-2">
          {FILTERS.map(([key, label, match]) => {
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
                {label}
                <span className="tabular-nums text-ink-muted">{appointments.filter(match).length}</span>
              </button>
            )
          })}
        </div>
        <Button variant="outline" disabled={disabled} onClick={onWalkIn}>
          <Plus aria-hidden="true" />
          Llegada sin turno
        </Button>
      </div>
      <p className="text-body-sm text-ink-muted">La recepción muestra el día elegido. Registrar la llegada solo se puede el mismo día.</p>
      {!shown.length ? (
        <EmptyState
          icon={<Users />}
          title={loaded ? "No hay pacientes en este estado para el día elegido." : "Cargando recepción…"}
        />
      ) : (
        GROUPS.map(([title, states], index) => {
          const rows = shown.filter((a) => states.includes(a.state)).sort(order)
          if (!rows.length) return null
          return (
            <section key={title} aria-labelledby={`recepcion-${index}`} className="space-y-2">
              <h3 id={`recepcion-${index}`} className="flex items-center gap-2 text-block">
                {title}
                <span className="text-body-sm font-normal tabular-nums text-ink-muted">{rows.length}</span>
              </h3>
              <ul className="divide-y divide-line rounded-card border border-line bg-surface">
                {rows.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 sm:flex-nowrap">
                    <span className="w-20 shrink-0 text-body font-semibold tabular-nums">
                      {a.starts_at ? localTime(a.starts_at, zone) : "Sin turno"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-body font-semibold">{a.patient_name}</p>
                      <p className="text-body-sm text-ink-muted">
                        {a.doctor_name}
                        {a.room ? ` · ${a.room}` : ""}
                        {a.state === "waiting" && a.arrived_at ? ` · llegó ${localTime(a.arrived_at, zone)}` : ""}
                      </p>
                    </div>
                    <AppointmentTag state={a.state} />
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
                      {action(a)}
                      <Button variant="ghost" tone="brand" onClick={() => onOpen(a)}>
                        Ver turno<span className="sr-only"> de {a.patient_name}</span>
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
