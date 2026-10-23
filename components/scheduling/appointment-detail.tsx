"use client"
import Link from "next/link"
import { AlertTriangle, Ban, Clock3, FileText, LogIn, LogOut, PlayCircle, Check, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { STATES, type Appointment } from "@/lib/scheduling/contracts"
import { withReturnTo } from "@/lib/ui-back"
import { patientDocument } from "@/lib/ui-patient"
import { AppointmentTag } from "./appointment-state"
import { localTime } from "./schedule-utils"

const ACTION_TITLE: Record<string, string> = {
  cancelled: "Cancelar el turno",
  absent: "Marcar ausente",
  left: "Se retiró sin atención",
  waiting: "Corregir asistencia: llegó",
}
const ACTION_BUTTON: Record<string, string> = {
  cancelled: "Cancelar turno",
  absent: "Marcar ausente",
  left: "Confirmar que se retiró",
  waiting: "Corregir asistencia",
}

/** Detalle del turno (rework L4): datos en lista, la acción que sigue arriba y las que cancelan aparte. */
export function AppointmentDetail({
  appointment: a,
  doctor,
  zone,
  today,
  disabled,
  action,
  reason,
  onReason,
  onCancelAction,
  onSubmitAction,
  onState,
  onReschedule,
}: {
  appointment: Appointment
  doctor: boolean
  zone: string
  today: string
  disabled: boolean
  action: string
  reason: string
  onReason: (reason: string) => void
  onCancelAction: () => void
  onSubmitAction: () => void
  onState: (state: string) => void
  onReschedule: () => void
}) {
  const isToday = a.service_day === today
  const open = ["scheduled", "waiting"].includes(a.state) && !a.consultation_id
  const rows: [string, string][] = [
    ["Horario", a.starts_at && a.ends_at ? `${localTime(a.starts_at, zone)} a ${localTime(a.ends_at, zone)}` : "Llegada sin turno"],
    ["Médico", a.doctor_name],
    ["Consultorio", a.room || "Sin consultorio asignado"],
    ["Documento", patientDocument({ dni: a.patient_document })],
    ["Tipo", a.kind === "scheduled" ? "Turno programado" : "Llegada sin turno"],
    ...(a.arrived_at ? ([["Llegó", localTime(a.arrived_at, zone)]] as [string, string][]) : []),
  ]
  const primary =
    ["scheduled", "absent", "left"].includes(a.state) && isToday
      ? { state: "waiting", label: a.state === "scheduled" ? "Registrar llegada" : "Corregir: llegó", Icon: LogIn, hint: "Pasa a «En espera» y el médico lo ve en Recepción." }
      : a.state === "waiting" && doctor && isToday
        ? { state: "in_progress", label: "Iniciar atención", Icon: PlayCircle, hint: "Pasa a «En atención» y se abre la consulta." }
        : a.state === "in_progress" && doctor
          ? { state: "attended", label: "Terminar atención", Icon: Check, hint: "Pasa a «Atendido»." }
          : null
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <AppointmentTag state={a.state} />
        {isToday && <span className="text-body-sm text-ink-muted">Hoy</span>}
      </div>
      <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-body-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="min-w-0 break-words font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {a.overbook && <p className="text-body-sm">Sobreturno autorizado por el médico.</p>}
      {a.needs_rescheduling && (
        <p className="flex items-start gap-2 rounded-control border border-caution-border bg-caution-soft p-3 text-body-sm text-caution-ink">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Este turno necesita revisión por un cambio de horarios.
        </p>
      )}
      {action ? (
        <form
          className="space-y-3 rounded-card border border-danger-border bg-danger-soft p-4"
          onSubmit={(e) => {
            e.preventDefault()
            onSubmitAction()
          }}
        >
          <h3 className="text-block">{ACTION_TITLE[action] ?? `Marcar: ${STATES[action]}`}</h3>
          <div className="space-y-1.5">
            <label htmlFor="turno-motivo" className="block text-body-sm font-semibold">
              Motivo administrativo
            </label>
            <textarea
              id="turno-motivo"
              className="field-input"
              rows={2}
              autoFocus
              required
              maxLength={300}
              value={reason}
              aria-describedby="turno-motivo-ayuda"
              onChange={(e) => onReason(e.target.value)}
            />
            <p id="turno-motivo-ayuda" className="text-body-sm text-ink-muted">
              Sin información clínica.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button tone={action === "waiting" ? "brand" : "danger"} disabled={disabled || !reason.trim()}>
              {ACTION_BUTTON[action] ?? "Confirmar cambio"}
            </Button>
            <Button variant="outline" type="button" disabled={disabled} onClick={onCancelAction}>
              Volver
            </Button>
          </div>
        </form>
      ) : (
        <>
          {primary && (
            <section aria-labelledby="turno-sigue" className="space-y-2">
              <h3 id="turno-sigue" className="text-block">
                Qué sigue
              </h3>
              <Button className="w-full" disabled={disabled} onClick={() => onState(primary.state)}>
                <primary.Icon aria-hidden="true" />
                {primary.label}
              </Button>
              <p className="text-body-sm text-ink-muted">{primary.hint}</p>
            </section>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {a.consultation_id && doctor && (
              <Button asChild variant="outline">
                <Link href={withReturnTo(`/consultations/${a.consultation_id}`, "/schedule")}>Abrir consulta</Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={`/patients/${a.patient_id}`}>
                <FileText aria-hidden="true" />
                Ver ficha del paciente
              </Link>
            </Button>
            {open && a.kind === "scheduled" && (
              <Button variant="outline" disabled={disabled} onClick={onReschedule}>
                <Clock3 aria-hidden="true" />
                Reprogramar
              </Button>
            )}
          </div>
          {(a.state === "scheduled" || a.state === "waiting" || open) && (
            <div className="space-y-1 border-t border-line pt-3">
              {a.state === "scheduled" && (
                <Button variant="ghost" tone="danger" className="-ml-3" disabled={disabled} onClick={() => onState("absent")}>
                  <Ban aria-hidden="true" />
                  Marcar ausente
                </Button>
              )}
              {a.state === "waiting" && (
                <Button variant="ghost" tone="danger" className="-ml-3" disabled={disabled} onClick={() => onState("left")}>
                  <LogOut aria-hidden="true" />
                  Se retiró sin atención
                </Button>
              )}
              {open && (
                <Button variant="ghost" tone="danger" className="-ml-3" disabled={disabled} onClick={() => onState("cancelled")}>
                  <X aria-hidden="true" />
                  Cancelar turno
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
