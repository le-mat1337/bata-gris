import { createClient } from "@/lib/supabase/server"
import Link from "next/link"
import { Plus, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConsultationList } from "@/components/consultations/consultation-list"

export default async function DashboardPage() {
  const supabase = await createClient()
  // Conteos exactos, propios por RLS; no inferir totales desde una lista limitada.
  const [total, validated] = await Promise.all([
    supabase.from("consultations").select("id", { count: "exact", head: true }),
    supabase.from("consultations").select("id", { count: "exact", head: true }).eq("status", "validated"),
  ])
  const activityUnavailable =
    total.error || validated.error || total.count === null || validated.count === null

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:p-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Tu espacio de trabajo</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Inicio</h1>
          <p className="mt-2 text-muted-foreground">Empezá una consulta o revisá el trabajo pendiente.</p>
        </div>
        <Button asChild size="lg">
          <Link href="/consultations/new">
            <Plus aria-hidden="true" />
            Nueva consulta
          </Link>
        </Button>
      </section>
      <ConsultationList mode="home" />
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
        <div>
          <h2 className="font-semibold">Tu actividad</h2>
          <p className="text-sm text-muted-foreground">
            {activityUnavailable
              ? "No se pudo cargar el resumen de actividad. Volvé a intentarlo en Métricas."
              : `${total.count} consultas · ${validated.count} validadas. Todo tu registro.`}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/metrics">
            Ver métricas
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </section>
    </div>
  )
}
