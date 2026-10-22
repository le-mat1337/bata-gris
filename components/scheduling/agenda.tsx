"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
  Settings2,
  Users,
  CheckCircle2,
  RefreshCw,
} from "lucide-react"
import { es } from "react-day-picker/locale"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Calendar } from "@/components/ui/calendar"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import {
  STATES,
  type ScheduleData,
  type Appointment,
  type FollowupRequest,
} from "@/lib/scheduling/contracts"
import { Booking, RequestCard, Availability } from "./schedule-forms"
import { useSchedule } from "./use-schedule"
import {
  dateLabel,
  dayInZone,
  localTime,
  nextDay,
  nextMonth,
  rangeFor,
  stateTone,
  type CalendarView,
  type ScheduleTab,
} from "./schedule-utils"
import "react-big-calendar/lib/css/react-big-calendar.css"
import "./schedule.css"
import { confirmAction } from "@/components/ui/confirm-dialog"
import { withReturnTo } from "@/lib/ui-back"
export { dayInZone } from "./schedule-utils"
const CalendarGrid = dynamic(() => import("./calendar-grid"), {
  ssr: false,
  loading: () => (
    <div className="schedule-empty" role="status">
      Cargando calendario…
    </div>
  ),
})
type BookingState = {
  patientId?: string
  appointment?: Appointment
  request?: FollowupRequest
  doctorId?: string
  start?: string
  day?: string
  walkin?: boolean
}
export type AgendaLocation = {
  day: string
  view: CalendarView
  tab: ScheduleTab
  doctors: string[]
}
export function Agenda({
  initial,
  initialDay,
  patientId,
  sourceConsultationId,
  initialLocation,
}: {
  initial: ScheduleData
  initialDay: string
  patientId?: string
  sourceConsultationId?: string
  initialLocation?: AgendaLocation
}) {
  const [location, setLocation] = useState<AgendaLocation>(
    initialLocation ?? {
      day: initialDay,
      view: "day",
      tab: "calendar",
      doctors: initial.doctors.filter((d) => d.active).map((d) => d.id),
    },
  )
  const [mobile, setMobile] = useState(false)
  const [source, setSource] = useState(sourceConsultationId)
  const [booking, setBooking] = useState<BookingState | null>(patientId ? { patientId } : null)
  const [selected, setSelected] = useState<Appointment | null>(null)
  const [action, setAction] = useState("")
  const [reason, setReason] = useState("")
  const [configure, setConfigure] = useState(false)
  const availabilityDirty = useRef(false)
  const setAvailabilityDirty = useCallback((dirty: boolean) => { availabilityDirty.current = dirty }, [])
  const [cancelled, setCancelled] = useState(false)
  const [receptionFilter, setReceptionFilter] = useState("all")
  const [chooseDate, setChooseDate] = useState(false)
  const [targetRequest, setTargetRequest] = useState<FollowupRequest | null>(null)
  const focusReturn = useRef<HTMLElement | null>(null)
  const newButton = useRef<HTMLButtonElement>(null)
  const effectiveView = mobile ? "day" : location.view
  const range = rangeFor(location.day, location.tab === "calendar" ? effectiveView : "day")
  const schedule = useSchedule(initial, range.start, range.days, (kind) => {
    if (["appointment", "walk_in", "status"].includes(kind)) {
      setBooking(null)
      setSelected(null)
      setAction("")
      setTargetRequest(null)
      setSource(undefined)
      const url = new URL(window.location.href)
      url.searchParams.delete("patient")
      url.searchParams.delete("source")
      window.history.replaceState(window.history.state, "", url)
    }
  })
  const { data, command, busy, uncertain, loaded } = schedule
  const disabled = busy || uncertain
  const visibleDoctors = data.doctors.filter((d) => location.doctors.includes(d.id))
  const doctors = effectiveView === "week" || mobile ? visibleDoctors.slice(0, 1) : visibleDoctors
  const allowedIds = new Set(
    (location.tab === "calendar" || mobile ? doctors : visibleDoctors).map((d) => d.id),
  )
  const appointments = loaded
    ? data.appointments.filter(
        (a) =>
          allowedIds.has(a.doctor_id) &&
          (cancelled ||
            (location.tab === "reception" && receptionFilter === "cancelled") ||
            a.state !== "cancelled"),
      )
    : []
  const daily = appointments.filter((a) => a.service_day === location.day)
  const active = selected ? (data.appointments.find((a) => a.id === selected.id) ?? selected) : null
  const requests = data.requests.filter((r) => location.doctors.includes(r.requester_id))
  const waitingCount = daily.filter((a) => ["waiting", "in_progress"].includes(a.state)).length
  const panelOpen = !!booking || !!selected || configure
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)")
    const update = () => setMobile(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set("day", location.day)
    url.searchParams.set("view", location.view)
    url.searchParams.set("tab", location.tab)
    url.searchParams.set("doctors", location.doctors.join(","))
    window.history.replaceState(window.history.state, "", url)
  }, [location])
  useEffect(() => {
    const read = () => {
      const p = new URLSearchParams(window.location.search)
      const day = p.get("day")
      if (day && /^\d{4}-\d{2}-\d{2}$/.test(day))
        setLocation((old) => ({
          ...old,
          day,
          view: ["day", "week", "month"].includes(p.get("view") ?? "")
            ? (p.get("view") as CalendarView)
            : "day",
          tab: ["calendar", "reception", "requests"].includes(p.get("tab") ?? "")
            ? (p.get("tab") as ScheduleTab)
            : "calendar",
          doctors: p.has("doctors")
            ? p
                .get("doctors")!
                .split(",")
                .filter((id) => initial.doctors.some((d) => d.id === id))
            : old.doctors,
        }))
    }
    window.addEventListener("popstate", read)
    return () => window.removeEventListener("popstate", read)
  }, [initial.doctors])
  const update = (patch: Partial<AgendaLocation>) => {
    if (!disabled) setLocation((old) => ({ ...old, ...patch }))
  }
  const selectDay = (day: string) => {
    update({ day, view: "day" })
    setChooseDate(false)
  }
  const rememberFocus = () => {
    focusReturn.current = document.activeElement as HTMLElement
  }
  const openBooking = (value: BookingState = {}) => {
    rememberFocus()
    setAction("")
    setSelected(null)
    setBooking({ doctorId: doctors.find((d) => d.active)?.id, ...value })
  }
  const openDetail = (a: Appointment) => {
    rememberFocus()
    setAction("")
    setReason("")
    setSelected(a)
  }
  const closePanel = async () => {
    if (configure && availabilityDirty.current && !(await confirmAction({ title: "Tenés cambios sin guardar. ¿Querés descartarlos?", confirmLabel: "Descartar cambios", tone: "danger" }))) return
    if (!disabled) {
      setBooking(null)
      setSelected(null)
      setConfigure(false)
      setAction("")
      setSource(undefined)
      const url = new URL(window.location.href)
      url.searchParams.delete("patient")
      url.searchParams.delete("source")
      window.history.replaceState(window.history.state, "", url)
    }
  }
  const chooseState = (a: Appointment, state: string) => {
    if (
      state === "cancelled" ||
      state === "absent" ||
      state === "left" ||
      (state === "waiting" && a.state !== "scheduled")
    ) {
      setAction(state)
      setReason("")
    } else void command("status", { id: a.id, version: a.version, state, reason: "" })
  }
  const feedback = (
    <>
      {schedule.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {schedule.error}
        </p>
      )}
      {uncertain && (
        <Button disabled={busy} onClick={() => void schedule.retry()}>
          Comprobar / reintentar la misma operación
        </Button>
      )}
    </>
  )
  const doctorSelect = (
    <select
      aria-label="Médico de la agenda"
      className="min-h-11 max-w-full rounded-lg border bg-white px-3 text-sm"
      value={doctors[0]?.id ?? ""}
      onChange={(e) => update({ doctors: [e.target.value] })}
    >
      <option value="" disabled>
        Elegir médico
      </option>
      {data.doctors.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
          {!d.active ? " · Inactivo" : ""}
        </option>
      ))}
    </select>
  )
  const picker = (
    <Calendar
      mode="single"
      locale={es}
      weekStartsOn={1}
      selected={new Date(`${location.day}T12:00:00`)}
      month={new Date(`${location.day}T12:00:00`)}
      onMonthChange={(d) =>
        update({ day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01` })
      }
      onSelect={(d) =>
        d &&
        selectDay(
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
        )
      }
      className="p-2"
    />
  )
  return (
    <div className="schedule-page">
      <header className="schedule-top">
        <div>
          <h1>Agenda</h1>
          <p>
            {data.hospital.name} <span title={data.hospital.zone}>· Hora del hospital</span>
          </p>
        </div>
        <Button ref={newButton} disabled={disabled} onClick={() => openBooking()}>
          <Plus className="h-4 w-4" />
          Nuevo turno
        </Button>
      </header>
      <nav aria-label="Secciones de agenda" className="schedule-tabs">
        {(
          [
            ["calendar", "Agenda", null],
            ["reception", "Recepción", waitingCount],
            ["requests", "Controles pendientes", requests.length],
          ] as const
        ).map(([tab, title, count]) => (
          <button
            key={tab}
            aria-current={location.tab === tab ? "page" : undefined}
            disabled={disabled}
            onClick={() => update({ tab })}
          >
            {title}
            {count !== null && <span className="schedule-count">{count}</span>}
          </button>
        ))}
      </nav>
      <div className="schedule-layout">
        <aside className="schedule-sidebar">
          <div className="schedule-mini">{picker}</div>
          <details className="mt-3 text-xs text-muted-foreground">
            <summary className="cursor-pointer">Ir a una fecha</summary>
            <label className="mt-2 block">
              Fecha del calendario
              <Input
                type="date"
                value={location.day}
                onChange={(e) => e.target.value && selectDay(e.target.value)}
              />
            </label>
          </details>
          <h2>Médicos</h2>
          {data.doctors.map((d) => (
            <label className="schedule-provider" key={d.id}>
              <input
                type="checkbox"
                checked={location.doctors.includes(d.id)}
                disabled={disabled}
                onChange={(e) =>
                  update({
                    doctors: e.target.checked
                      ? [...location.doctors, d.id]
                      : location.doctors.filter((id) => id !== d.id),
                  })
                }
              />
              <span>
                {d.name}
                {!d.active && <small className="block text-muted-foreground">Inactivo</small>}
              </span>
            </label>
          ))}
          <div className="mt-6 border-t pt-4">
            <Button
              variant="ghost"
              className="w-full justify-start text-xs"
              disabled={disabled}
              onClick={() => {
                rememberFocus()
                setConfigure(true)
              }}
            >
              <Settings2 className="h-4 w-4" />
              Horarios y ausencias
            </Button>
          </div>
          <p className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
            <span
              className={`h-1.5 w-1.5 rounded-full ${schedule.offline ? "bg-amber-500" : "bg-emerald-500"}`}
            />
            {schedule.offline ? "Sin conexión" : "Actualización automática"}
          </p>
        </aside>
        <main className="schedule-main" aria-label="Contenido de agenda">
          <div className="schedule-mobile-tools">
            <Button variant="outline" size="sm" onClick={() => setChooseDate(!chooseDate)}>
              <CalendarDays className="h-4 w-4" />
              Elegir fecha
            </Button>
            {doctorSelect}
            <Button
              aria-label="Horarios y ausencias"
              variant="outline"
              size="icon"
              onClick={() => {
                rememberFocus()
                setConfigure(true)
              }}
            >
              <Settings2 className="h-4 w-4" />
            </Button>
          </div>
          {chooseDate && mobile && (
            <div className="schedule-mini mb-4">
              {picker}
              <label className="block p-2 text-sm">
                Ir a fecha
                <Input
                  type="date"
                  value={location.day}
                  onChange={(e) => e.target.value && selectDay(e.target.value)}
                />
              </label>
            </div>
          )}
          <div className="schedule-toolbar">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => update({ day: dayInZone(data.hospital.zone) })}
              >
                Hoy
              </Button>
              <Button
                aria-label="Período anterior"
                variant="ghost"
                size="icon"
                disabled={disabled}
                onClick={() =>
                  update({
                    day:
                      effectiveView === "month" && location.tab === "calendar"
                        ? nextMonth(location.day, -1)
                        : nextDay(
                            location.day,
                            effectiveView === "week" && location.tab === "calendar" ? -7 : -1,
                          ),
                  })
                }
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                aria-label="Período siguiente"
                variant="ghost"
                size="icon"
                disabled={disabled}
                onClick={() =>
                  update({
                    day:
                      effectiveView === "month" && location.tab === "calendar"
                        ? nextMonth(location.day, 1)
                        : nextDay(
                            location.day,
                            effectiveView === "week" && location.tab === "calendar" ? 7 : 1,
                          ),
                  })
                }
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <h2>
                {dateLabel(location.day, location.tab === "calendar" && effectiveView === "month")}
              </h2>
            </div>
            {location.tab === "calendar" && (
              <div className="schedule-view-switch">
                {(
                  [
                    ["day", "Día"],
                    ["week", "Semana"],
                    ["month", "Mes"],
                  ] as const
                ).map(([view, label]) => (
                  <button
                    key={view}
                    aria-pressed={location.view === view}
                    disabled={disabled}
                    onClick={() => update({ view })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {schedule.offline && (
            <div
              role="alert"
              className="mb-3 flex items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
            >
              No se pudo actualizar. Los datos pueden estar desactualizados.
              <Button variant="outline" size="sm" onClick={() => void schedule.reload()}>
                <RefreshCw className="h-4 w-4" />
                Reintentar
              </Button>
            </div>
          )}
          {!panelOpen && feedback}
          {schedule.notice && (
            <p role="status" className="sr-only">
              {schedule.notice}
            </p>
          )}
          {location.tab === "calendar" && (
            <>
              {effectiveView === "week" && !mobile && <div className="mb-3">{doctorSelect}</div>}
              {targetRequest && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 p-3 text-sm">
                  <p>
                    Elegí un horario para <strong>{targetRequest.patient_name}</strong>
                  </p>
                  <Button variant="ghost" size="sm" onClick={() => setTargetRequest(null)}>
                    Cancelar selección
                  </Button>
                </div>
              )}
              <div className="mb-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {loaded
                    ? "Seleccioná un espacio libre para reservar"
                    : "Actualizando calendario…"}
                </span>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={cancelled}
                    onChange={(e) => setCancelled(e.target.checked)}
                  />
                  Ver cancelados
                </label>
              </div>
              {!doctors.length ? (
                <div className="schedule-empty">
                  <Users className="h-8 w-8" />
                  <p>Seleccioná un médico para ver su agenda.</p>
                </div>
              ) : (
                <CalendarGrid
                  data={data}
                  day={location.day}
                  view={effectiveView}
                  doctors={doctors}
                  appointments={appointments.filter((a) => a.kind === "scheduled")}
                  disabled={disabled || !loaded}
                  onDay={selectDay}
                  onEvent={openDetail}
                  onSlot={(doctorId, day, start) =>
                    openBooking({
                      doctorId,
                      day,
                      start,
                      ...(targetRequest
                        ? { request: targetRequest, patientId: targetRequest.patient_id }
                        : {}),
                    })
                  }
                />
              )}
              <div className="schedule-legend">
                <span>
                  <i />
                  Programado
                </span>
                <span>
                  <i className="waiting" />
                  En espera
                </span>
                <span>
                  <i className="active" />
                  En atención
                </span>
                <span>
                  <i className="done" />
                  Atendido
                </span>
                <span>Franjas rayadas: no disponible</span>
              </div>
            </>
          )}
          {location.tab === "reception" && (
            <>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <select
                  aria-label="Estado de recepción"
                  className="min-h-11 rounded-lg border bg-white px-3 text-sm"
                  value={receptionFilter}
                  onChange={(e) => setReceptionFilter(e.target.value)}
                >
                  {[
                    ["all", "Todos los estados"],
                    ["scheduled", "Por llegar"],
                    ["waiting", "En espera"],
                    ["in_progress", "En atención"],
                    ["attended", "Atendidos"],
                    ["absent", "Ausentes"],
                    ["left", "Se retiraron"],
                    ["cancelled", "Cancelados"],
                  ].map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  disabled={disabled}
                  onClick={() => openBooking({ walkin: true, day: dayInZone(data.hospital.zone) })}
                >
                  <Plus className="h-4 w-4" />
                  Llegada sin turno
                </Button>
              </div>
              <div className="space-y-3">
                {daily
                  .filter((a) => receptionFilter === "all" || a.state === receptionFilter)
                  .sort((a, b) => {
                    const rank: Record<string, number> = {
                      in_progress: 0,
                      waiting: 1,
                      scheduled: 2,
                      attended: 3,
                      absent: 4,
                      left: 5,
                      cancelled: 6,
                    }
                    return (
                      rank[a.state] - rank[b.state] ||
                      (a.state === "waiting"
                        ? (a.arrived_at ?? "").localeCompare(b.arrived_at ?? "")
                        : (a.starts_at ?? "").localeCompare(b.starts_at ?? ""))
                    )
                  })
                  .map((a) => (
                    <article key={a.id} className="schedule-reception-row">
                      <span className="schedule-reception-time">
                        {a.starts_at ? localTime(a.starts_at, data.hospital.zone) : "Sin turno"}
                      </span>
                      <div className="schedule-reception-person">
                        <strong>{a.patient_name}</strong>
                        <p>
                          {a.doctor_name}
                          {a.room ? ` · ${a.room}` : ""}
                        </p>
                      </div>
                      <span className={`schedule-badge ${stateTone[a.state]}`}>
                        {STATES[a.state]}
                      </span>
                      <Button size="sm" variant="outline" onClick={() => openDetail(a)}>
                        Ver turno
                      </Button>
                    </article>
                  ))}
                {!daily.some((a) => receptionFilter === "all" || a.state === receptionFilter) && (
                  <div className="schedule-empty">
                    <Users className="h-8 w-8" />
                    <p>
                      {loaded
                        ? "No hay pacientes en este estado para el día seleccionado."
                        : "Cargando recepción…"}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
          {location.tab === "requests" && (
            <>
              <p className="mb-5 text-sm text-muted-foreground">
                Coordiná los próximos controles solicitados por los médicos. Las solicitudes se
                muestran independientemente de la fecha del calendario.
              </p>
              <div className="grid gap-4 xl:grid-cols-2">
                {requests.map((r) => (
                  <RequestCard
                    key={r.id}
                    request={r}
                    disabled={disabled}
                    command={command}
                    onBook={() => {
                      setTargetRequest(r)
                      update({
                        tab: "calendar",
                        view: "day",
                        doctors: [r.requester_id],
                        day: dayInZone(data.hospital.zone),
                      })
                    }}
                  />
                ))}
              </div>
              {!requests.length && (
                <div className="schedule-empty">
                  <CheckCircle2 className="h-8 w-8" />
                  <p>No hay controles pendientes.</p>
                </div>
              )}
            </>
          )}
        </main>
      </div>
      <Sheet
        open={panelOpen}
        onOpenChange={(open) => {
          if (!open) closePanel()
        }}
      >
        <SheetContent
          className="schedule-panel"
          overlayClassName="bg-slate-950/20"
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            const target = focusReturn.current
            ;(target?.isConnected ? target : newButton.current)?.focus()
          }}
          onEscapeKeyDown={(e) => {
            if (disabled) e.preventDefault()
          }}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <SheetHeader className="mb-7 text-left">
            <SheetTitle>
              {configure
                ? "Horarios y ausencias"
                : booking
                  ? booking.walkin
                    ? "Registrar llegada sin turno"
                    : booking.appointment
                      ? "Reprogramar turno"
                      : "Nuevo turno"
                  : active?.patient_name}
            </SheetTitle>
            <SheetDescription>
              {configure
                ? "Elegí los días y horarios de atención. Sin horarios configurados, podés reservar libremente."
                : booking
                  ? booking.walkin
                    ? "Se registra la llegada de hoy, sin ocupar un horario."
                    : "Elegí paciente y horario. La disponibilidad se comprueba al guardar."
                  : active
                    ? `${dateLabel(active.service_day)} · ${active.starts_at ? localTime(active.starts_at, data.hospital.zone) : "Sin turno"}`
                    : "Detalle del turno"}
            </SheetDescription>
          </SheetHeader>
          <div className="mb-4 space-y-3">{feedback}</div>
          {booking && (
            <Booking
              key={booking.appointment?.id ?? booking.request?.id ?? "new"}
              data={data}
              day={booking.day ?? location.day}
              initialPatient={booking.patientId}
              initialDoctor={booking.doctorId}
              initialStart={booking.start}
              walkin={!!booking.walkin}
              appointment={booking.appointment}
              request={booking.request}
              sourceConsultationId={source}
              disabled={disabled}
              command={command}
              onClose={closePanel}
            />
          )}
          {configure && (
            <Availability data={data} day={location.day} disabled={disabled} command={command} onDirtyChange={setAvailabilityDirty} />
          )}
          {!booking && !configure && active && (
            <div className="space-y-6">
              <div className="rounded-xl bg-slate-50 p-4">
                <span className={`schedule-badge ${stateTone[active.state]}`}>
                  {STATES[active.state]}
                </span>
                <p className="mt-4 font-medium">{active.doctor_name}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {active.starts_at && active.ends_at
                    ? `${localTime(active.starts_at, data.hospital.zone)}–${localTime(active.ends_at, data.hospital.zone)} · `
                    : ""}
                  {active.room || "Sin consultorio asignado"}
                </p>
                {active.patient_document && (
                  <p className="mt-2 text-sm">Documento: {active.patient_document}</p>
                )}
                {active.overbook && (
                  <p className="mt-2 text-sm">Sobreturno autorizado por el médico</p>
                )}
                {active.needs_rescheduling && (
                  <p className="mt-3 text-sm font-medium text-amber-800">
                    Este turno necesita revisión por un cambio de disponibilidad.
                  </p>
                )}
              </div>
              {action ? (
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void command("status", {
                      id: active.id,
                      version: selected!.version,
                      state: action,
                      reason,
                    })
                  }}
                >
                  <h3 className="font-semibold">
                    {action === "cancelled"
                      ? "Cancelar turno"
                      : action === "waiting"
                        ? "Corregir asistencia"
                        : `Marcar: ${STATES[action]}`}
                  </h3>
                  <label className="block">
                    Motivo administrativo
                    <Input
                      autoFocus
                      required
                      maxLength={300}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Ingresá el motivo, sin información clínica"
                    />
                  </label>
                  <div className="flex gap-2">
                    <Button disabled={disabled || !reason.trim()}>Confirmar cambio</Button>
                    <Button
                      variant="outline"
                      type="button"
                      disabled={disabled}
                      onClick={() => setAction("")}
                    >
                      Volver
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  {["scheduled", "absent", "left"].includes(active.state) &&
                    active.service_day === dayInZone(data.hospital.zone) && (
                      <Button
                        className="w-full"
                        disabled={disabled}
                        onClick={() => chooseState(active, "waiting")}
                      >
                        {active.state === "scheduled" ? "Registrar llegada" : "Corregir: llegó"}
                      </Button>
                    )}
                  {active.state === "waiting" &&
                    data.role === "doctor" &&
                    active.service_day === dayInZone(data.hospital.zone) && (
                      <Button
                        className="w-full"
                        disabled={disabled}
                        onClick={() => chooseState(active, "in_progress")}
                      >
                        Iniciar atención
                      </Button>
                    )}
                  {active.state === "in_progress" && data.role === "doctor" && (
                    <Button
                      className="w-full"
                      disabled={disabled}
                      onClick={() => chooseState(active, "attended")}
                    >
                      Terminar atención
                    </Button>
                  )}
                  {active.consultation_id && data.role === "doctor" && (
                    <Button asChild variant="outline" className="w-full">
                      <Link href={withReturnTo(`/consultations/${active.consultation_id}`, "/schedule")}>Abrir consulta</Link>
                    </Button>
                  )}
                  <Button asChild variant="outline" className="w-full">
                    <Link href={`/patients/${active.patient_id}`}>Ver ficha del paciente</Link>
                  </Button>
                  {["scheduled", "waiting"].includes(active.state) && !active.consultation_id && (
                    <>
                      {active.kind === "scheduled" && (
                        <Button
                          variant="outline"
                          className="w-full"
                          disabled={disabled}
                          onClick={() =>
                            openBooking({ appointment: active, patientId: active.patient_id })
                          }
                        >
                          <Clock3 className="h-4 w-4" />
                          Reprogramar
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        className="w-full text-red-700"
                        disabled={disabled}
                        onClick={() => chooseState(active, "cancelled")}
                      >
                        Cancelar turno
                      </Button>
                    </>
                  )}
                  {active.state === "scheduled" && (
                    <Button
                      variant="ghost"
                      className="w-full"
                      disabled={disabled}
                      onClick={() => chooseState(active, "absent")}
                    >
                      Marcar ausente
                    </Button>
                  )}
                  {active.state === "waiting" && (
                    <Button
                      variant="ghost"
                      className="w-full"
                      disabled={disabled}
                      onClick={() => chooseState(active, "left")}
                    >
                      Se retiró sin atención
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
