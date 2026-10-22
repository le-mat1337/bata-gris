import type { Snapshot } from "@/lib/voice/contracts"
import { PATIENT_SELECT } from "@/lib/patients/server"
import type { PatientDetails } from "@/lib/patients/details"
import { notFound } from "next/navigation"
import { clinicalSession } from "@/lib/clinical/server"
import { VoiceWorkspace, SavedDocument } from "@/components/consultations/voice-workspace"
import { backTarget } from "@/lib/ui-back"
export default async function ConsultationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const [{ id }, { returnTo }] = await Promise.all([params, searchParams]), auth = await clinicalSession(id)
  if (auth.response) notFound()
  const { data, error } = await auth.client.from("consultations").select(`id,patient:patients(${PATIENT_SELECT})`).eq("id", id).single()
  if (error || !data) {
    const confirmed = await auth.client.rpc("confirmed_document", { p_id: id })
    if (confirmed.error || !confirmed.data) notFound()
    return <div className="mx-auto max-w-4xl space-y-6 p-6"><h1 className="text-2xl font-semibold">Consulta confirmada</h1><a className="underline" href={`/api/consultations/${id}/final-report`}>Descargar PDF</a><SavedDocument snapshot={confirmed.data as Snapshot} /></div>
  }
  const raw: unknown = data.patient
  const patient = (Array.isArray(raw) ? raw[0] : raw) as PatientDetails
  return <VoiceWorkspace id={id} patient={patient} back={backTarget(returnTo)} />
}
