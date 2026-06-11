import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle, PlusCircle } from "lucide-react"
import { ConsultationList } from "@/components/consultations/consultation-list"

/**
 * Dashboard de la zona protegida (Sesión 5). Reemplaza al prototipo
 * monolítico legacy: sin paciente demo, sin grabación directa, sin IA.
 * El flujo de consulta vive en /consultations/new.
 */
export default function DashboardPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-white p-4">
      <div className="mx-auto max-w-4xl space-y-8 py-8">
        <header className="text-center">
          <h1 className="text-4xl font-bold text-gray-900">InterOMed</h1>
          <p className="mt-2 text-lg text-gray-600">
            Sistema de consulta médica asistida por IA. Soporte a la decisión clínica <strong>no autónomo</strong>:
            toda salida de IA requiere validación médica.
          </p>
        </header>

        <div className="flex justify-center">
          <Button asChild size="lg" className="bg-blue-600 hover:bg-blue-700">
            <Link href="/consultations/new">
              <PlusCircle className="mr-2 h-5 w-5" />
              Nueva consulta
            </Link>
          </Button>
        </div>

        <Alert className="border-blue-200 bg-blue-50">
          <AlertTriangle className="h-4 w-4 text-blue-600" />
          <AlertDescription className="text-blue-800">
            Prototipo en desarrollo: usar únicamente con casos ficticios. La grabación requiere consentimiento verbal
            del paciente y la transcripción debe ser revisada y confirmada por el médico.
          </AlertDescription>
        </Alert>

        <ConsultationList />
      </div>
    </div>
  )
}
