import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

/**
 * Card de una métrica escalar del dashboard del médico (Sesión 16).
 *
 * Presentacional puro: recibe un valor YA agregado (no clínico) y lo muestra. No
 * hace fetch ni toca DB. Espeja el estilo de las cards del panel admin.
 */
export function DashboardMetricCard({
  label,
  value,
  hint,
}: {
  label: string
  value: string
  hint?: string
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-medium text-slate-500">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-xl font-semibold tracking-tight text-slate-900">{value}</p>
        {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
      </CardContent>
    </Card>
  )
}
