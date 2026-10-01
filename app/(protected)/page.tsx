import { HomeDashboard } from "@/components/home/home-dashboard"
import { redirect } from "next/navigation"
import { staffSession } from "@/lib/scheduling/session"
export default async function DashboardPage() {
 if ((await staffSession()).staff?.role === "secretary") redirect("/schedule")
 return <HomeDashboard />
}
