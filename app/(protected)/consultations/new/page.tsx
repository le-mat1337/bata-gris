import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { NewConsultationFlow } from "@/components/consultations/new-consultation-flow"

/**
 * Nueva consulta (Sesión 5; minimización legal en Sesión 8): draft →
 * consentimiento → grabación → transcripción efímera → resumen clínico →
 * confirmación (summarized). La transcripción literal no se persiste. Sin IA
 * de análisis en este flujo.
 */
export default function NewConsultationPage() {
  return (
    <div>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:py-8">
        <div>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-500 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Nueva consulta</h1>
          <p className="mt-1 text-pretty text-slate-600">
            Identificá al paciente y registrá la consulta. Después podrás revisar el resumen y el análisis.
          </p>
        </div>
        <NewConsultationFlow />
      </div>
    </div>
  )
}
