import { redirect } from "next/navigation"
import { isCalendarDay } from "@/lib/home/dates"
import { shiftDay } from "@/lib/metrics/clinical"
export default async function PopulationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const p = await searchParams
  if (
    typeof p.start === "string" &&
    typeof p.end === "string" &&
    isCalendarDay(p.start) &&
    isCalendarDay(p.end)
  )
    redirect(`/metrics?period=custom&start=${p.start}&through=${shiftDay(p.end, -1)}`)
  redirect("/metrics")
}
