import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AdminUsageOverview } from "@/lib/admin/usage-analytics"

/**
 * Cards de resumen global del panel admin de uso (Sesión 15).
 *
 * Presentacional puro: recibe agregados YA calculados server-side (detrás de
 * requireAdmin). No hace fetch ni toca DB. No muestra contenido clínico ni PII de
 * pacientes: solo conteos agregados de uso.
 */

function formatRelativeOrDate(iso: string | null): string {
  if (!iso) return "Sin actividad"
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })
}

export function AdminUsageOverviewCards({ overview }: { overview: AdminUsageOverview }) {
  const cards: { label: string; value: string; hint?: string }[] = [
    {
      label: "Médicos activos",
      value: `${overview.activeDoctors}`,
      hint: `de ${overview.totalDoctors} con cuenta`,
    },
    { label: "Consultas totales", value: `${overview.totalConsultations}` },
    { label: "Consultas confirmadas", value: `${overview.validatedConsultations}` },
    {
      label: "Horas registradas",
      value: `${overview.totalRecordingHours} h`,
      hint: "grabación/consulta",
    },
    { label: "PDFs descargados", value: `${overview.pdfDownloads}` },
    {
      label: "Última actividad",
      value: formatRelativeOrDate(overview.lastActivityAt),
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map((card) => (
        <Card key={card.label} className="tone-account tone-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">{card.label}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-semibold tracking-tight text-foreground">{card.value}</p>
            {card.hint ? <p className="mt-1 text-xs text-muted-foreground">{card.hint}</p> : null}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
