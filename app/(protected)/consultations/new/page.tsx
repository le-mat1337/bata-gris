import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { NewConsultationFlow } from "@/components/consultations/new-consultation-flow"

/**
 * Nueva consulta (Sesión 5): draft → consentimiento → grabación →
 * transcripción → revisión → confirmación (transcribed). Sin IA.
 */
export default function NewConsultationPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-white p-4">
      <div className="mx-auto max-w-3xl space-y-6 py-8">
        <div>
          <Link href="/" className="inline-flex items-center gap-1 text-sm text-blue-700 hover:underline">
            <ArrowLeft className="h-4 w-4" />
            Volver al inicio
          </Link>
          <h1 className="mt-2 text-3xl font-bold text-gray-900">Nueva consulta</h1>
          <p className="text-gray-600">
            La consulta se crea como borrador; la grabación requiere consentimiento verbal del paciente y la
            transcripción debe confirmarse antes de guardarse.
          </p>
        </div>
        <NewConsultationFlow />
      </div>
    </div>
  )
}
