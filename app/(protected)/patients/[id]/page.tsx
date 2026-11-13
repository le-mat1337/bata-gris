import { staffSession } from "@/lib/scheduling/session"
import { SecretaryPatients } from "@/components/scheduling/secretary-patients"
import { notFound } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { PATIENT_SELECT } from "@/lib/patients/server"
import type { PatientDetails } from "@/lib/patients/details"
import { PatientRecordView } from "@/components/patients/patient-record"
import { getTranslations } from "next-intl/server"
import { backTarget, patientsBack } from "@/lib/ui-back"
export const dynamic = "force-dynamic"
export default async function PatientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ returnTo?: string }>
}) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const auth = await staffSession()
  if (auth.staff?.role === "secretary") return <SecretaryPatients initialId={id} />
  const supabase = await createClient()
  const { data, error } = await supabase.from("patients").select(PATIENT_SELECT).eq("id", id).maybeSingle()
  // i18n-ignore: mensaje interno; la pantalla de error (error.tsx) muestra su propio texto traducido
  if (error) throw new Error("No se pudo cargar la ficha")
  if (!data) notFound()
  const { returnTo } = await searchParams
  const tShell = await getTranslations("staffShell")
  const fallback = patientsBack(tShell)
  const back = backTarget(returnTo, fallback, tShell)
  return <PatientRecordView patient={data as PatientDetails} back={back.href.startsWith(`/patients/${id}`) ? fallback : back} />
}
