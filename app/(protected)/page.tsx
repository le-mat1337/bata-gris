import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle, PlusCircle } from "lucide-react"
import { ConsultationList } from "@/components/consultations/consultation-list"
import { DashboardMetrics } from "@/components/dashboard/dashboard-metrics"
import { createClient } from "@/lib/supabase/server"
import { getDoctorDashboardData } from "@/lib/dashboard/queries"
import { getDoctorDashboardPreferences } from "@/lib/dashboard/preferences"
import { APP_NAME } from "@/lib/brand"

/**
 * Dashboard de la zona protegida.
 *
 * Sesión 16: la home suma una sección "Tus métricas" CONFIGURABLE por el médico
 * (cards + gráficos simples de uso propio). Todo se calcula server-side con el
 * cliente de SESIÓN (anon key + cookies + RLS): NUNCA service role, nunca lectura
 * de contenido clínico ni PII de paciente. El listado de consultas recientes se
 * mantiene. El layout protegido ya garantizó sesión + perfil completo.
 */

// Depende de la sesión y de datos que cambian con la actividad del médico.
export const dynamic = "force-dynamic"

export default async function DashboardPage() {
  const supabase = await createClient()

  // Agregados de uso propio + preferencias visuales, en paralelo (ambos RLS-bound).
  const [dashboardData, enabledMetrics] = await Promise.all([
    getDoctorDashboardData(supabase),
    getDoctorDashboardPreferences(supabase),
  ])

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{APP_NAME}</h1>
              <p className="max-w-2xl text-pretty text-slate-600">
                Asistente clínico para consultas médicas con IA. La transcripción se revisa y toda
                salida orientativa requiere <strong className="font-semibold text-slate-800">validación profesional</strong>.
              </p>
            </div>
            <Button asChild size="lg" className="shrink-0">
              <Link href="/consultations/new">
                <PlusCircle className="mr-2 h-5 w-5" />
                Nueva consulta
              </Link>
            </Button>
          </div>
        </section>

        <DashboardMetrics data={dashboardData} initialEnabledMetrics={enabledMetrics} />

        <Alert className="border-amber-200 bg-amber-50/70">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <AlertDescription className="text-sm text-amber-800">
            Prototipo en desarrollo: usar únicamente con casos ficticios. La grabación requiere
            consentimiento verbal del paciente y la transcripción debe ser revisada y confirmada por
            el médico.
          </AlertDescription>
        </Alert>

        <ConsultationList />
      </div>
    </div>
  )
}
