import { notFound } from "next/navigation"
import { z } from "zod"
import { staffSession } from "@/lib/scheduling/session"
import { Agenda, type AgendaLocation } from "@/components/scheduling/agenda"
import { dayInZone, rangeFor } from "@/components/scheduling/schedule-utils"
import { isCalendarDay } from "@/lib/home/dates"
export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const auth = await staffSession()
  if (!auth.staff || !auth.hospital) notFound()
  const query = await searchParams
  const day =
    typeof query.day === "string" && isCalendarDay(query.day)
      ? query.day
      : dayInZone(auth.hospital.zone)
  const view = z.enum(["day", "week", "month"]).catch("day").parse(query.view)
  const tab = z.enum(["calendar", "reception", "requests"]).catch("calendar").parse(query.tab)
  const range = rangeFor(day, tab === "calendar" ? view : "day")
  const { data, error } = await auth.client.rpc("schedule_read", {
    p_day: range.start,
    p_days: range.days,
  })
  // i18n-ignore: mensaje interno del límite de error (Next no lo muestra en producción)
  if (error || data?.status !== 200) throw new Error("No se pudo cargar la agenda")
  const doctors =
    typeof query.doctors === "string"
      ? query.doctors
          .split(",")
          .filter((id) => data.doctors.some((d: { id: string }) => d.id === id))
      : data.doctors.filter((d: { active: boolean }) => d.active).map((d: { id: string }) => d.id)
  const location: AgendaLocation = { day, view, tab, doctors }
  return (
    <Agenda
      initial={data}
      initialDay={day}
      initialLocation={location}
      patientId={
        z.string().uuid().safeParse(query.patient).success ? (query.patient as string) : undefined
      }
      sourceConsultationId={
        z.string().uuid().safeParse(query.source).success ? (query.source as string) : undefined
      }
    />
  )
}
