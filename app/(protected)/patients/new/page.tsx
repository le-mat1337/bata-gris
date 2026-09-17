import Link from "next/link"
import { PatientEditor } from "@/components/patients/patient-editor"
export default function NewPatientPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:p-8">
      <Link className="inline-flex min-h-11 items-center text-primary underline" href="/patients">
        Volver a pacientes
      </Link>
      <h1 className="text-3xl font-semibold">Nueva ficha</h1>
      <PatientEditor />
    </div>
  )
}
