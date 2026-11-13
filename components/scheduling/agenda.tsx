"use client"
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react"
import dynamic from "next/dynamic"
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Plus, RefreshCw, SlidersHorizontal, Users } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { enUS, es } from "react-day-picker/locale"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { DayInput, isCompleteDay } from "@/components/ui/day-input"
import { NativeSelect } from "@/components/ui/native-select"
import { EmptyState } from "@/components/ui/empty-state"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { type ScheduleData, type Appointment, type FollowupRequest } from "@/lib/scheduling/contracts"
import { zoneCity } from "@/lib/ui-zones"
import { capitalize } from "@/lib/i18n/format"
import type { AppLocale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"
import { Booking, RequestCard, Availability } from "./schedule-forms"
import { AppointmentDetail } from "./appointment-detail"
import { Reception } from "./reception"
import { APPOINTMENT_STATE } from "./appointment-state"
import { useSchedule } from "./use-schedule"
import {
  dateLabel,
  dayInZone,
  displayTime,
  nextDay,
  nextMonth,
  rangeFor,
  shortDayLabel,
  weekRangeParts,
  type CalendarView,
  type ScheduleTab,
} from "./schedule-utils"
import "react-big-calendar/lib/css/react-big-calendar.css"
import "./schedule.css"
import { confirmAction } from "@/components/ui/confirm-dialog"
export { dayInZone } from "./schedule-utils"
function CalendarLoading() {
  const t = useTranslations("schedule.agenda")
  return (
    <div className="schedule-empty" role="status">
      {t("loadingCalendar")}
    </div>
  )
}
const CalendarGrid = dynamic(() => import("./calendar-grid"), {
  ssr: false,
  loading: () => <CalendarLoading />,
})
// El selector de fecha empieza la semana el lunes en los dos idiomas: coincide con la vista semanal y el mes.
const DAY_PICKER_LOCALE: Record<AppLocale, typeof es> = { "es-AR": es, "en-US": enUS }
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
// Etiquetas en schedule.agenda.tabs (larga y corta para el celular).
const TABS: ScheduleTab[] = ["calendar", "reception", "requests"]
const LEGEND = ["scheduled", "waiting", "in_progress", "attended", "absent"] as const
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
  const t = useTranslations("schedule")
  const locale = useLocale()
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
  const setAvailabilityDirty = useCallback((dirty: boolean) => {
    availabilityDirty.current = dirty
  }, [])
  const [cancelled, setCancelled] = useState(false)
  const [receptionFilter, setReceptionFilter] = useState("all")
  const [chooseDate, setChooseDate] = useState(false)
  const [goTo, setGoTo] = useState("")
  const [targetRequest, setTargetRequest] = useState<FollowupRequest | null>(null)
  const focusReturn = useRef<HTMLElement | null>(null)
  const newButton = useRef<HTMLButtonElement>(null)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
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
  const zone = data.hospital.zone
  const today = dayInZone(zone)
  const multiple = data.doctors.length > 1
  const visibleDoctors = data.doctors.filter((d) => location.doctors.includes(d.id))
  const doctors = effectiveView === "week" || mobile ? visibleDoctors.slice(0, 1) : visibleDoctors
  const allowedIds = new Set((location.tab === "calendar" || mobile ? doctors : visibleDoctors).map((d) => d.id))
  const ofDay = loaded ? data.appointments.filter((a) => allowedIds.has(a.doctor_id) && a.service_day === location.day) : []
  const appointments = loaded
    ? data.appointments.filter((a) => allowedIds.has(a.doctor_id) && (cancelled || a.state !== "cancelled"))
    : []
  const active = selected ? (data.appointments.find((a) => a.id === selected.id) ?? selected) : null
  const requests = data.requests.filter((r) => location.doctors.includes(r.requester_id))
  const waitingCount = ofDay.filter((a) => ["waiting", "in_progress"].includes(a.state)).length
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
          view: ["day", "week", "month"].includes(p.get("view") ?? "") ? (p.get("view") as CalendarView) : "day",
          tab: ["calendar", "reception", "requests"].includes(p.get("tab") ?? "") ? (p.get("tab") as ScheduleTab) : "calendar",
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
  const openHours = () => {
    rememberFocus()
    setConfigure(true)
  }
  const closePanel = async () => {
    if (
      configure &&
      availabilityDirty.current &&
      !(await confirmAction({ title: t("discard.title"), confirmLabel: t("discard.confirm"), tone: "danger" }))
    )
      return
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
    if (state === "cancelled" || state === "absent" || state === "left" || (state === "waiting" && a.state !== "scheduled")) {
      setAction(state)
      setReason("")
    } else void command("status", { id: a.id, version: a.version, state, reason: "" })
  }
  const step = (amount: number) =>
    update({
      day:
        effectiveView === "month" && location.tab === "calendar"
          ? nextMonth(location.day, amount)
          : nextDay(location.day, effectiveView === "week" && location.tab === "calendar" ? 7 * amount : amount),
    })
  const unit = location.tab === "calendar" && effectiveView === "week" ? "week" : location.tab === "calendar" && effectiveView === "month" ? "month" : "day"
  const title =
    location.tab === "calendar" && effectiveView === "week"
      ? t("agenda.weekRange", weekRangeParts(location.day, locale))
      : dateLabel(location.day, locale, location.tab === "calendar" && effectiveView === "month")
  const shortDay = shortDayLabel(location.day, locale)
  const mobileTitle =
    location.tab === "calendar" && effectiveView !== "day" ? title : location.day === today ? t("todayDate", { date: shortDay }) : shortDay
  const feedback = (
    <>
      {schedule.error && (
        <p role="alert" className="rounded-control border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink">
          {schedule.error}
        </p>
      )}
      {uncertain && (
        <Button disabled={busy} onClick={() => void schedule.retry()}>
          {t("agenda.retrySame")}
        </Button>
      )}
    </>
  )
  const doctorSelect = (label: string, className?: string) => (
    <NativeSelect
      aria-label={label}
      className={cn("w-auto min-w-[14rem] max-w-full", className)}
      value={doctors[0]?.id ?? ""}
      disabled={disabled}
      onChange={(e) => update({ doctors: [e.target.value] })}
    >
      <option value="" disabled>
        {t("agenda.chooseDoctor")}
      </option>
      {data.doctors.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
          {!d.active ? ` · ${t("inactive")}` : ""}
        </option>
      ))}
    </NativeSelect>
  )
  const picker = (
    <Calendar
      mode="single"
      locale={DAY_PICKER_LOCALE[locale]}
      weekStartsOn={1}
      selected={new Date(`${location.day}T12:00:00`)}
      month={new Date(`${location.day}T12:00:00`)}
      onMonthChange={(d) => update({ day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01` })}
      onSelect={(d) =>
        d && selectDay(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)
      }
      className="schedule-mini p-2"
      classNames={{
        month_caption: "flex h-11 items-center justify-center",
        caption_label: "text-body font-semibold first-letter:uppercase",
        nav: "absolute inset-x-1 top-2 flex items-center justify-between",
        button_previous: "inline-grid h-11 w-11 place-items-center rounded-control text-ink hover:bg-surface-muted",
        button_next: "inline-grid h-11 w-11 place-items-center rounded-control text-ink hover:bg-surface-muted",
        weekday: "w-9 text-meta font-semibold text-ink-muted",
        day: "h-9 w-9 p-0 text-center",
        day_button: "h-9 w-9 rounded-control text-body-sm tabular-nums hover:bg-surface-muted",
        selected: "[&>button]:bg-brand [&>button]:font-bold [&>button]:text-white [&>button]:hover:bg-brand",
        today: "[&>button]:font-bold [&>button]:ring-1 [&>button]:ring-inset [&>button]:ring-brand",
        outside: "text-ink-subtle",
      }}
    />
  )
  const goToForm = (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (isCompleteDay(goTo)) {
          selectDay(goTo)
          setGoTo("")
        }
      }}
    >
      <fieldset className="space-y-1.5">
        <legend className="text-body-sm font-semibold">{t("agenda.goToDate")}</legend>
        <DayInput id="agenda-ir" value={goTo} onChange={setGoTo} disabled={disabled} />
      </fieldset>
      <Button type="submit" variant="outline" className="w-full" disabled={disabled || !isCompleteDay(goTo)}>
        {t("agenda.go")}
      </Button>
    </form>
  )
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = e.key === "ArrowRight" ? index + 1 : e.key === "ArrowLeft" ? index - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null
    if (next === null) return
    e.preventDefault()
    const tab = TABS[(next + TABS.length) % TABS.length]
    update({ tab })
    tabRefs.current[tab]?.focus()
  }
  const counts: Record<ScheduleTab, number | null> = { calendar: null, reception: waitingCount, requests: requests.length }
  return (
    <div className="mx-auto max-w-page space-y-5 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-title-sm sm:text-title">{t("agenda.title")}</h1>
          <p className="text-body text-ink-muted">{t("agenda.subtitle", { hospital: data.hospital.name, city: zoneCity(zone) })}</p>
        </div>
        <Button ref={newButton} disabled={disabled} onClick={() => openBooking()}>
          <Plus aria-hidden="true" />
          {t("newAppointment")}
        </Button>
      </header>
      <div role="tablist" aria-label={t("agenda.sections")} className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {TABS.map((tab, index) => {
          const on = location.tab === tab
          const count = counts[tab]
          return (
            <button
              key={tab}
              ref={(n) => {
                tabRefs.current[tab] = n
              }}
              id={`agenda-tab-${tab}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="agenda-panel"
              tabIndex={on ? 0 : -1}
              disabled={disabled}
              onClick={() => update({ tab })}
              onKeyDown={(e) => onTabKey(e, index)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-body-sm font-semibold",
                on ? "border-brand text-brand-ink" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              <span className="sm:hidden">{t(`agenda.tabs.${tab}.short`)}</span>
              <span className="hidden sm:inline">{t(`agenda.tabs.${tab}.label`)}</span>
              {count !== null && (
                <span className={cn("rounded-full px-2 text-meta font-bold tabular-nums", on ? "bg-brand text-white" : "bg-surface-muted text-ink-muted")}>
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="grid gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside className="hidden space-y-4 lg:block" aria-label={t("agenda.dateAndDoctors")}>
          <section aria-label={t("agenda.chooseDay")} className="rounded-card border border-line bg-surface">
            {picker}
          </section>
          <details className="rounded-card border border-line bg-surface">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-body-sm font-semibold">
              <CalendarDays className="size-4 text-ink-muted" aria-hidden="true" />
              {t("agenda.goToDate")}
            </summary>
            <div className="border-t border-line p-3">{goToForm}</div>
          </details>
          {multiple && (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-meta font-semibold uppercase tracking-wide text-ink-muted">{t("agenda.doctors")}</legend>
              {data.doctors.map((d) => (
                <label className="flex min-h-11 items-center gap-3" key={d.id}>
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-[var(--brand)]"
                    checked={location.doctors.includes(d.id)}
                    disabled={disabled}
                    onChange={(e) =>
                      update({
                        doctors: e.target.checked ? [...location.doctors, d.id] : location.doctors.filter((id) => id !== d.id),
                      })
                    }
                  />
                  <span className="text-body-sm">
                    {d.name}
                    {!d.active && <span className="block text-meta text-ink-muted">{t("inactive")}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <Button variant="outline" className="w-full" disabled={disabled} onClick={openHours}>
            <SlidersHorizontal aria-hidden="true" />
            {t("agenda.hoursAndTimeOff")}
          </Button>
          <p className="flex items-center gap-2 text-body-sm text-ink-muted" role="status">
            <span className={cn("size-2 rounded-full", schedule.offline ? "bg-caution" : "bg-ok")} aria-hidden="true" />
            {schedule.offline ? t("agenda.offline") : t("agenda.upToDate")}
          </p>
        </aside>
        <section id="agenda-panel" role="tabpanel" aria-labelledby={`agenda-tab-${location.tab}`} className="min-w-0 space-y-4">
          {location.tab !== "requests" && (
            <>
              <div className="hidden flex-wrap items-center justify-between gap-3 lg:flex">
                <div className="flex flex-wrap items-center gap-1">
                  <Button variant="outline" disabled={disabled} onClick={() => update({ day: today })}>
                    {t("today")}
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("agenda.previous", { unit })} disabled={disabled} onClick={() => step(-1)}>
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("agenda.next", { unit })} disabled={disabled} onClick={() => step(1)}>
                    <ChevronRight aria-hidden="true" />
                  </Button>
                  <h2 className="ml-2 text-section first-letter:uppercase">{title}</h2>
                </div>
                {location.tab === "calendar" && <ViewSwitch view={location.view} disabled={disabled} onChange={(view) => update({ view })} />}
              </div>
              <div className="space-y-3 lg:hidden">
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" aria-label={t("agenda.previous", { unit })} disabled={disabled} onClick={() => step(-1)}>
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    className="min-w-0 flex-1"
                    aria-expanded={chooseDate}
                    aria-controls="agenda-elegir-fecha"
                    aria-label={t("agenda.chooseDate", { date: mobileTitle })}
                    onClick={() => setChooseDate(!chooseDate)}
                  >
                    <CalendarDays className="text-brand-ink" aria-hidden="true" />
                    <span className="truncate first-letter:uppercase">{mobileTitle}</span>
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={t("agenda.next", { unit })} disabled={disabled} onClick={() => step(1)}>
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
                {chooseDate && (
                  <div id="agenda-elegir-fecha" className="space-y-3 rounded-card border border-line bg-surface p-3">
                    {picker}
                    {goToForm}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" disabled={disabled} onClick={() => update({ day: today })}>
                    {t("today")}
                  </Button>
                  {location.tab === "calendar" && <ViewSwitch view={location.view} disabled={disabled} onChange={(view) => update({ view })} className="hidden md:inline-flex" />}
                  <span className="min-w-0 flex-1" />
                  <Button variant="outline" disabled={disabled} onClick={openHours}>
                    <SlidersHorizontal aria-hidden="true" />
                    {t("agenda.hours")}
                  </Button>
                </div>
                {multiple && (location.tab === "calendar" || mobile) && (
                  <label className="block space-y-1.5">
                    <span className="block text-body-sm font-semibold">{t("doctor")}</span>
                    {doctorSelect(t("agenda.scheduleDoctor"), "w-full")}
                  </label>
                )}
              </div>
            </>
          )}
          {schedule.offline && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-caution-border bg-caution-soft p-3 text-body-sm text-caution-ink">
              {t("agenda.refreshFailed")}
              <Button variant="outline" size="sm" onClick={() => void schedule.reload()}>
                <RefreshCw aria-hidden="true" />
                {t("retry")}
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
              {effectiveView === "week" && !mobile && (
                <div className="hidden flex-wrap items-center gap-3 lg:flex">
                  <label className="flex items-center gap-2 text-body-sm">
                    <span className="shrink-0 font-semibold">{t("agenda.scheduleOf")}</span>
                    {doctorSelect(t("agenda.scheduleDoctor"))}
                  </label>
                  <p className="text-body-sm text-ink-muted">{t("agenda.weekOneDoctor")}</p>
                </div>
              )}
              {targetRequest && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-brand-border bg-brand-soft p-3 text-body-sm">
                  <p>{t.rich("agenda.chooseTimeFor", { name: targetRequest.patient_name, b: (chunks) => <strong>{chunks}</strong> })}</p>
                  <Button variant="ghost" size="sm" onClick={() => setTargetRequest(null)}>
                    {t("agenda.cancelSelection")}
                  </Button>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <p className="text-body-sm text-ink-muted">{loaded ? t("agenda.tapToBook") : t("agenda.updatingCalendar")}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <ul className="hidden flex-wrap gap-x-3 gap-y-1 text-meta text-ink-muted xl:flex" aria-label={t("agenda.legend")}>
                    {LEGEND.map((state) => {
                      const { Icon } = APPOINTMENT_STATE[state]
                      return (
                        <li key={state} className="inline-flex items-center gap-1.5">
                          <Icon className="size-3.5" aria-hidden="true" />
                          {t("appointmentState", { state })}
                        </li>
                      )
                    })}
                    <li className="inline-flex items-center gap-1.5">
                      <span className="schedule-hatch inline-block h-3.5 w-5 rounded-sm border border-line" aria-hidden="true" />
                      {t("agenda.closed")}
                    </li>
                  </ul>
                  <label className="inline-flex min-h-11 items-center gap-2 text-body-sm">
                    <input type="checkbox" className="size-5 accent-[var(--brand)]" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} />
                    {t("agenda.showCancelled")}
                  </label>
                </div>
              </div>
              {!doctors.length ? (
                <EmptyState icon={<Users />} title={t("agenda.chooseDoctorEmpty")} />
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
                      ...(targetRequest ? { request: targetRequest, patientId: targetRequest.patient_id } : {}),
                    })
                  }
                />
              )}
            </>
          )}
          {location.tab === "reception" && (
            <Reception
              appointments={ofDay}
              loaded={loaded}
              filter={receptionFilter}
              onFilter={setReceptionFilter}
              zone={zone}
              today={today}
              doctor={data.role === "doctor"}
              disabled={disabled}
              onWalkIn={() => openBooking({ walkin: true, day: today })}
              onOpen={openDetail}
              onState={chooseState}
            />
          )}
          {location.tab === "requests" && (
            <>
              <h2 className="sr-only">{t("agenda.tabs.requests.label")}</h2>
              <p className="text-body text-ink-muted">{t("agenda.requestsIntro")}</p>
              {requests.length ? (
                <div className="grid items-start gap-4 xl:grid-cols-2">
                  {[...requests]
                    .sort((a, b) => a.due_date.localeCompare(b.due_date))
                    .map((r) => (
                      <RequestCard
                        key={r.id}
                        request={r}
                        today={today}
                        disabled={disabled}
                        command={command}
                        onBook={() => {
                          setTargetRequest(r)
                          update({ tab: "calendar", view: "day", doctors: [r.requester_id], day: today })
                        }}
                      />
                    ))}
                </div>
              ) : (
                <EmptyState icon={<CheckCircle2 />} title={t("agenda.noRequests")} />
              )}
              {requests.length > 0 && (
                <p className="text-body-sm text-ink-muted">{t("agenda.requestsHelp")}</p>
              )}
            </>
          )}
        </section>
      </div>
      <Sheet
        open={panelOpen}
        onOpenChange={(open) => {
          if (!open) closePanel()
        }}
      >
        <SheetContent
          side="right"
          overlayClassName="bg-[#1e293b66]"
          className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[480px]"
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
          <div className="shrink-0 border-b border-line px-5 py-4 pr-14">
            <SheetTitle className="break-words text-section leading-tight">
              {configure
                ? t("agenda.hoursAndTimeOff")
                : booking
                  ? booking.walkin
                    ? t("agenda.panel.walkIn")
                    : booking.appointment
                      ? t("agenda.panel.reschedule")
                      : t("newAppointment")
                  : active?.patient_name}
            </SheetTitle>
            <SheetDescription className="text-body-sm text-ink-muted">
              {configure
                ? t("agenda.panel.hoursHint")
                : booking
                  ? booking.walkin
                    ? t("agenda.panel.walkInHint")
                    : t("agenda.panel.bookingHint")
                  : active
                    ? `${capitalize(locale, dateLabel(active.service_day, locale))} · ${active.starts_at ? displayTime(active.starts_at, zone, locale) : t("noAppointment")}`
                    : t("agenda.panel.details")}
            </SheetDescription>
          </div>
          {booking ? (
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
              feedback={feedback}
            />
          ) : (
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {feedback}
              {configure && <Availability data={data} day={location.day} disabled={disabled} command={command} onDirtyChange={setAvailabilityDirty} />}
              {!configure && active && (
                <AppointmentDetail
                  appointment={active}
                  doctor={data.role === "doctor"}
                  zone={zone}
                  today={today}
                  disabled={disabled}
                  action={action}
                  reason={reason}
                  onReason={setReason}
                  onCancelAction={() => setAction("")}
                  onSubmitAction={() => void command("status", { id: active.id, version: selected!.version, state: action, reason })}
                  onState={(state) => chooseState(active, state)}
                  onReschedule={() => openBooking({ appointment: active, patientId: active.patient_id })}
                />
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
function ViewSwitch({ view, disabled, onChange, className }: { view: CalendarView; disabled: boolean; onChange: (view: CalendarView) => void; className?: string }) {
  const t = useTranslations("schedule.agenda.views")
  return (
    <div role="group" aria-label={t("label")} className={cn("inline-flex rounded-control border border-line bg-surface-muted p-1", className)}>
      {(["day", "week", "month"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          disabled={disabled}
          onClick={() => onChange(value)}
          className={cn(
            "min-h-9 rounded-md px-4 text-body-sm font-semibold",
            view === value ? "bg-surface text-ink shadow-card" : "text-ink-muted hover:text-ink",
          )}
        >
          {t(value)}
        </button>
      ))}
    </div>
  )
}
