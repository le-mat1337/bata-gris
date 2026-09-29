import { PATIENT_SELECT } from "@/lib/patients/server"
import type { PatientDetails } from "@/lib/patients/details"
import { notFound } from "next/navigation"
import { clinicalSession } from "@/lib/clinical/server"
import { VoiceWorkspace } from "@/components/consultations/voice-workspace"
export default async function ConsultationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, auth = await clinicalSession(id)
  if (auth.response) notFound()
  const { data, error } = await auth.client.from("consultations").select(`id,patient:patients(${PATIENT_SELECT})`).eq("id", id).single()
  if (error || !data) notFound()
  const raw: unknown = data.patient
  const patient = (Array.isArray(raw) ? raw[0] : raw) as PatientDetails
  return <VoiceWorkspace id={id} patient={patient} />
}
