"use client"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { AlertTriangle, Ban, Clock3, FileText, LogIn, LogOut, PlayCircle, Check, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Appointment } from "@/lib/scheduling/contracts"
import { withReturnTo } from "@/lib/ui-back"
import { patientDocument } from "@/lib/ui-patient"
import { usePatientText } from "@/components/patients/use-patient-text"
import { AppointmentTag } from "./appointment-state"
import { displayTime } from "./schedule-utils"

// Acciones que piden motivo antes de cambiar el estado (título y botón en schedule.detail.actions).
const REASON_ACTIONS = ["cancelled", "absent", "left", "waiting"] as const
type ReasonAction = (typeof REASON_ACTIONS)[number]
const isReasonAction = (action: string): action is ReasonAction => (REASON_ACTIONS as readonly string[]).includes(action)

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
  const t = useTranslations("schedule")
  const locale = useLocale()
  const text = usePatientText()
  const time = (value: string) => displayTime(value, zone, locale)
  const isToday = a.service_day === today
  const open = ["scheduled", "waiting"].includes(a.state) && !a.consultation_id
  const rows: [string, string][] = [
    [
      t("detail.time"),
      a.starts_at && a.ends_at ? t("timeRange", { from: time(a.starts_at), until: time(a.ends_at) }) : t("walkIn"),
    ],
    [t("detail.doctor"), a.doctor_name],
    [t("detail.room"), a.room || t("detail.noRoom")],
    [t("detail.document"), patientDocument({ dni: a.patient_document }, text)],
    [t("detail.type"), a.kind === "scheduled" ? t("detail.scheduledAppointment") : t("walkIn")],
    ...(a.arrived_at ? ([[t("detail.arrived"), time(a.arrived_at)]] as [string, string][]) : []),
  ]
  const primary =
    ["scheduled", "absent", "left"].includes(a.state) && isToday
      ? {
          state: "waiting",
          label: a.state === "scheduled" ? t("checkIn") : t("detail.correctArrived"),
          Icon: LogIn,
          hint: t("detail.checkInHint"),
        }
      : a.state === "waiting" && doctor && isToday
        ? { state: "in_progress", label: t("startVisit"), Icon: PlayCircle, hint: t("detail.startVisitHint") }
        : a.state === "in_progress" && doctor
          ? { state: "attended", label: t("detail.endVisit"), Icon: Check, hint: t("detail.endVisitHint") }
          : null
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <AppointmentTag state={a.state} />
        {isToday && <span className="text-body-sm text-ink-muted">{t("today")}</span>}
      </div>
      <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-body-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="min-w-0 break-words font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {a.overbook && <p className="text-body-sm">{t("detail.overbookApproved")}</p>}
      {a.needs_rescheduling && (
        <p className="flex items-start gap-2 rounded-control border border-caution-border bg-caution-soft p-3 text-body-sm text-caution-ink">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t("detail.needsReview")}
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
          <h3 className="text-block">
            {isReasonAction(action) ? t(`detail.actions.${action}.title`) : t("detail.markAs", { state: t("appointmentState", { state: action }) })}
          </h3>
          <div className="space-y-1.5">
            <label htmlFor="turno-motivo" className="block text-body-sm font-semibold">
              {t("detail.reason")}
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
              {t("noClinicalInfo")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button tone={action === "waiting" ? "brand" : "danger"} disabled={disabled || !reason.trim()}>
              {isReasonAction(action) ? t(`detail.actions.${action}.button`) : t("detail.confirmChange")}
            </Button>
            <Button variant="outline" type="button" disabled={disabled} onClick={onCancelAction}>
              {t("detail.back")}
            </Button>
          </div>
        </form>
      ) : (
        <>
          {primary && (
            <section aria-labelledby="turno-sigue" className="space-y-2">
              <h3 id="turno-sigue" className="text-block">
                {t("detail.nextStep")}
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
                <Link href={withReturnTo(`/consultations/${a.consultation_id}`, "/schedule")}>{t("detail.openConsultation")}</Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={`/patients/${a.patient_id}`}>
                <FileText aria-hidden="true" />
                {t("detail.viewRecord")}
              </Link>
            </Button>
            {open && a.kind === "scheduled" && (
              <Button variant="outline" disabled={disabled} onClick={onReschedule}>
                <Clock3 aria-hidden="true" />
                {t("detail.reschedule")}
              </Button>
            )}
          </div>
          {(a.state === "scheduled" || a.state === "waiting" || open) && (
            <div className="space-y-1 border-t border-line pt-3">
              {a.state === "scheduled" && (
                <Button variant="ghost" tone="danger" className="-ml-3" disabled={disabled} onClick={() => onState("absent")}>
                  <Ban aria-hidden="true" />
                  {t("detail.actions.absent.button")}
                </Button>
              )}
              {a.state === "waiting" && (
                <Button variant="ghost" tone="danger" className="-ml-3" disabled={disabled} onClick={() => onState("left")}>
                  <LogOut aria-hidden="true" />
                  {t("detail.actions.left.title")}
                </Button>
              )}
              {open && (
                <Button variant="ghost" tone="danger" className="-ml-3" disabled={disabled} onClick={() => onState("cancelled")}>
                  <X aria-hidden="true" />
                  {t("detail.actions.cancelled.button")}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
