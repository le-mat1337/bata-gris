import { notFound } from "next/navigation"
import { staffSession } from "@/lib/scheduling/session"
export default async function ClinicalLayout({ children }: { children: React.ReactNode }) {
 if ((await staffSession()).staff?.role !== "doctor") notFound()
 return children
}
