"use client"
import {
  cloneElement,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react"
import {
  Calendar,
  momentLocalizer,
  type EventProps,
  type EventWrapperProps,
} from "react-big-calendar"
import moment from "moment-timezone"
import "moment/locale/es"
import { useLocale, useTranslations } from "next-intl"
import type { AppLocale } from "@/lib/i18n/config"
import type { Appointment, ScheduleData } from "@/lib/scheduling/contracts"
import { availabilityAt, dayInZone, displayTime, localTime, type CalendarView } from "./schedule-utils"
import { APPOINTMENT_STATE } from "./appointment-state"
// Inglés de EE. UU. con la semana desde el lunes, como el resto de la agenda (weekStart, rangos del servidor y
// selector de fecha): con el «en» de moment la semana y el mes empezarían el domingo y faltaría un día de datos.
const EN_MONDAY = "en-us-monday"
if (!moment.locales().includes(EN_MONDAY)) moment.defineLocale(EN_MONDAY, { parentLocale: "en", week: { dow: 1, doy: 4 } })
const CULTURE: Record<AppLocale, string> = { "es-AR": "es", "en-US": EN_MONDAY }
// 24 h en es-AR; 12 h con AM/PM en en-US (guía de estilo).
const TIME: Record<AppLocale, string> = { "es-AR": "HH:mm", "en-US": "h:mm A" }
type Event = {
  id: string
  title: string
  start: Date
  end: Date
  resourceId: string
  appointment: Appointment
}
function AccessibleEvent({ children }: EventWrapperProps<Event> & { children?: ReactNode }) {
  return isValidElement(children)
    ? cloneElement(children as ReactElement<{ tabIndex?: number; role?: string }>, {
        tabIndex: 0,
        role: "button",
      })
    : null
}
function EventContent({ event }: EventProps<Event>) {
  const t = useTranslations("schedule")
  const locale = useLocale()
  const a = event.appointment
  const meta = APPOINTMENT_STATE[a.state] ?? APPOINTMENT_STATE.scheduled
  return (
    <div className="schedule-event-content">
      <span className="schedule-event-line">
        <span className="schedule-event-time">{moment(event.start).format(TIME[locale])}</span>
        <strong>{event.title}</strong>
      </span>
      <span className="schedule-event-state">
        <meta.Icon aria-hidden="true" />
        {t("appointmentState", { state: a.state })}
        {a.overbook ? ` · ${t("calendar.overbook")}` : ""}
        {a.needs_rescheduling ? ` · ${t("calendar.checkTime")}` : ""}
      </span>
    </div>
  )
}
const initials = (name: string) =>
  name
    .replace(/^(Dr\.?|Dra\.?)\s*/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
export default function CalendarGrid({
  data,
  day,
  view,
  doctors,
  appointments,
  disabled,
  onDay,
  onSlot,
  onEvent,
}: {
  data: ScheduleData
  day: string
  view: CalendarView
  doctors: ScheduleData["doctors"]
  appointments: Appointment[]
  disabled: boolean
  onDay: (day: string) => void
  onSlot: (doctor: string, day: string, start: string) => void
  onEvent: (appointment: Appointment) => void
}) {
  const t = useTranslations("schedule")
  const locale = useLocale()
  const culture = CULTURE[locale]
  const zone = data.hospital.zone
  const localizer = useMemo(() => {
    moment.tz.setDefault(zone)
    moment.locale(culture)
    return momentLocalizer(moment)
  }, [zone, culture])
  useEffect(
    () => () => {
      moment.tz.setDefault()
    },
    [],
  )
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = root.current
    if (!node || view !== "month") return
    // React Big Calendar marca el mes como tabla, pero los turnos (botones) quedan fuera de las celdas
    // (axe aria-required-children). Sin esa semántica parcial, el mes se recorre como días y turnos.
    const strip = () =>
      node.querySelectorAll(".rbc-month-view[role], .rbc-month-view [role]").forEach((el) => {
        if (["table", "row", "rowgroup", "cell", "columnheader"].includes(el.getAttribute("role") ?? "")) el.removeAttribute("role")
      })
    strip()
    const observer = new MutationObserver(strip)
    observer.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ["role"] })
    return () => observer.disconnect()
  }, [view])
  const events = useMemo(
    () =>
      appointments
        .filter((a) => a.starts_at && a.ends_at)
        .map((a) => ({
          id: a.id,
          title: a.patient_name,
          start: new Date(a.starts_at!),
          end: new Date(a.ends_at!),
          resourceId: a.doctor_id,
          appointment: a,
        })),
    [appointments],
  )
  const at = (time: string) => moment.tz(`${day}T${time}`, zone).toDate()
  const bounds = [
    ...data.rules
      .filter((r) => doctors.some((d) => d.id === r.doctor_id))
      .flatMap((r) => [
        Number(r.start_time.slice(0, 2)),
        Math.ceil(Number(r.end_time.slice(0, 2)) + Number(r.end_time.slice(3, 5)) / 60),
      ]),
    ...data.exceptions
      .filter((e) => doctors.some((d) => d.id === e.doctor_id))
      .flatMap((e) => [
        Number(e.start_time.slice(0, 2)),
        Math.ceil(Number(e.end_time.slice(0, 2)) + Number(e.end_time.slice(3, 5)) / 60),
      ]),
    ...events.flatMap((e) => [moment(e.start).hour(), moment(e.end).hour() + 1]),
  ]
  const unrestricted = doctors.some((d) => !data.rules.some((r) => r.doctor_id === d.id))
  const min = unrestricted ? 0 : Math.max(0, Math.min(8, ...bounds)),
    max = unrestricted ? 24 : Math.min(24, Math.max(19, ...bounds))
  return (
    <div ref={root} className={`schedule-grid-scroll ${view === "month" ? "schedule-month" : ""}`}>
      <div
        className="schedule-grid-inner"
        style={view === "day" ? { minWidth: Math.max(300, doctors.length * 230 + 65) } : undefined}
      >
        <Calendar<Event, ScheduleData["doctors"][number]>
          localizer={localizer}
          culture={culture}
          date={at("12:00")}
          view={view}
          views={["day", "week", "month"]}
          toolbar={false}
          events={events}
          resources={view === "day" ? doctors : undefined}
          resourceIdAccessor="id"
          resourceTitleAccessor="name"
          startAccessor="start"
          endAccessor="end"
          resourceAccessor="resourceId"
          titleAccessor="title"
          min={at(`${String(min).padStart(2, "0")}:00`)}
          max={max === 24 ? at("23:59:59") : at(`${String(max).padStart(2, "0")}:00`)}
          scrollToTime={at("08:00")}
          step={15}
          timeslots={2}
          dayLayoutAlgorithm="no-overlap"
          selectable={disabled ? false : "ignoreEvents"}
          onSelecting={() => !disabled}
          onNavigate={(date) => onDay(dayInZone(zone, date))}
          onView={() => {}}
          onSelectSlot={(slot) => {
            const selected = dayInZone(zone, slot.start)
            if (view === "month") {
              onDay(selected)
              return
            }
            const doctor = String(slot.resourceId ?? doctors[0]?.id ?? "")
            if (doctor && !disabled) onSlot(doctor, selected, slot.start.toISOString())
          }}
          onSelectEvent={(event) => onEvent(event.appointment)}
          onKeyPressEvent={(event, keyboard) => {
            if ("key" in keyboard && (keyboard.key === "Enter" || keyboard.key === " ")) {
              keyboard.preventDefault()
              onEvent(event.appointment)
            }
          }}
          onDrillDown={(date) => onDay(dayInZone(zone, date))}
          onShowMore={(_, date) => onDay(dayInZone(zone, date))}
          slotPropGetter={(date, resourceId) => {
            const doctor = String(resourceId ?? (view === "week" ? doctors[0]?.id : "") ?? "")
            if (!doctor) return {}
            const availability = availabilityAt(
              data,
              doctor,
              dayInZone(zone, date),
              localTime(date.toISOString(), zone),
            )
            return {
              className: availability.available ? "schedule-slot-open" : "schedule-slot-closed",
              title: availability.reason ?? (availability.available ? t("calendar.slotOpen") : t("calendar.slotClosed")),
            }
          }}
          eventPropGetter={(event) => ({
            className: `appt-${event.appointment.state} ${event.appointment.needs_rescheduling ? "schedule-event-warning" : ""}`,
          })}
          tooltipAccessor={(event) =>
            `${event.title} · ${displayTime(event.start.toISOString(), zone, locale)}–${displayTime(event.end.toISOString(), zone, locale)} · ${event.appointment.doctor_name} · ${t("appointmentState", { state: event.appointment.state })}`
          }
          components={{
            // El encabezado por defecto usa role="columnheader" fuera de una fila (axe aria-required-parent).
            header: ({ label }: { label: ReactNode }) => <span className="capitalize">{label}</span>,
            event: EventContent,
            eventWrapper: AccessibleEvent,
            resourceHeader: ({ resource }) => (
              <div className="schedule-resource">
                <span className="schedule-avatar" aria-hidden="true">
                  {initials(resource.name)}
                </span>
                <span>
                  {resource.name}
                  {!resource.active && <small> · {t("inactive")}</small>}
                </span>
              </div>
            ),
          }}
          formats={{
            timeGutterFormat: TIME[locale],
            eventTimeRangeFormat: ({ start, end }) =>
              `${moment(start).format(TIME[locale])}–${moment(end).format(TIME[locale])}`,
            dayFormat: "ddd D",
            weekdayFormat: "dddd",
            dateFormat: "D",
          }}
          messages={{
            today: t("calendar.messages.today"),
            previous: t("calendar.messages.previous"),
            next: t("calendar.messages.next"),
            month: t("calendar.messages.month"),
            week: t("calendar.messages.week"),
            day: t("calendar.messages.day"),
            agenda: t("calendar.messages.agenda"),
            date: t("calendar.messages.date"),
            time: t("calendar.messages.time"),
            event: t("calendar.messages.event"),
            noEventsInRange: t("calendar.messages.noEvents"),
            showMore: (total) => t("calendar.messages.showMore", { total }),
          }}
        />
      </div>
    </div>
  )
}
