import { documentLabel } from "@/lib/patients/presentation"
import { ClinicalTimeline } from "@/components/consultations/clinical-timeline"
import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { PATIENT_SELECT } from "@/lib/patients/server"
import { PatientEditor, type PatientRecord } from "@/components/patients/patient-editor"
import { RegistryList } from "@/components/patients/registry-list"
export const dynamic = "force-dynamic"
export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("patients")
    .select(PATIENT_SELECT)
    .eq("id", id)
    .maybeSingle()
  if (error) throw new Error("No se pudo cargar la ficha")
  if (!data) notFound()
  const patient = data as PatientRecord
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:p-8">
      <Link className="inline-flex min-h-11 items-center text-primary underline" href="/patients">
        Volver a pacientes
      </Link>
      <h1 className="break-words text-3xl font-semibold">
        {patient.full_name || "Paciente sin nombre informado"}
      </h1>
      <p className="break-words">
        {documentLabel(patient)} · Nacimiento: {patient.birth_date || "No informado"}
      </p>
      <p className="break-all text-sm text-muted-foreground">Ficha: {patient.id}</p>
      <section id="datos">
        <PatientEditor patient={patient} />
      </section>
      <section id="historial" className="space-y-4">
        <h2 className="text-2xl font-semibold">Historial de este paciente</h2>
        <p className="text-sm text-muted-foreground">
          Cada consulta conserva su estado. Este historial no infiere antecedentes ni diagnósticos
          longitudinales.
        </p>
        <ClinicalTimeline patientId={id} />
        <RegistryList kind="consultations" patientId={id} />
      </section>
    </div>
  )
}
