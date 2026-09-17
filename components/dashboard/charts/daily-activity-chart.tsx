"use client"

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { DoctorUsageDailyPoint } from "@/lib/metrics/types"

/**
 * Gráfico de actividad diaria (consultas creadas por día, últimos 30 días) del
 * dashboard del médico (Sesión 16). Recibe la serie YA agregada (no clínica).
 * Rellena los días sin actividad con 0 para una línea continua. Si la serie
 * llega vacía, el contenedor decide el empty state.
 */

/** Etiqueta corta `DD/MM` desde `YYYY-MM-DD` (sin tocar zona horaria). */
function shortDate(isoDay: string): string {
  const [, month, day] = isoDay.split("-")
  return `${day}/${month}`
}

/**
 * Completa los días faltantes entre el primer y el último punto con count 0,
 * para que la línea no salte huecos. Asume `series` ordenada asc por fecha.
 */
function fillGaps(series: DoctorUsageDailyPoint[]): { day: string; count: number }[] {
  if (series.length === 0) return []
  const counts = new Map(series.map((p) => [p.date, p.consultationsCreated]))
  const out: { day: string; count: number }[] = []
  const start = new Date(`${series[0].date}T00:00:00Z`)
  const end = new Date(`${series[series.length - 1].date}T00:00:00Z`)
  for (let d = start; d.getTime() <= end.getTime(); d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10)
    out.push({ day: iso, count: counts.get(iso) ?? 0 })
  }
  return out
}

export function DailyActivityChart({ series }: { series: DoctorUsageDailyPoint[] }) {
  const data = fillGaps(series).map((p) => ({ label: shortDate(p.day), count: p.count }))

  return (
    <div>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={{ stroke: "#cbd5e1" }}
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={false}
            width={32}
          />
          <Tooltip
            cursor={{ stroke: "#cbd5e1" }}
            contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
          />
          <Line type="monotone" dataKey="count" stroke="#0d9488" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
      <details className="mt-3">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">Ver valores en tabla</summary>
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th scope="col">Categoría</th>
              <th scope="col">Cantidad</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="py-1 font-normal">
                  {row.label}
                </th>
                <td>{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
