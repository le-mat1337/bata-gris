"use client"

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

/**
 * Gráfico de barras genérico para distribuciones agregadas del dashboard del
 * médico (Sesión 16): modalidad de carga, estados, género y edad.
 *
 * Recibe puntos `{ label, count }` YA agregados (no clínicos, sin pacientes
 * individuales). Renderiza incluso con todo en cero (eje + barras vacías): el
 * empty state "sin actividad" lo decide el contenedor, no este componente.
 */

export interface BarDatum {
  label: string
  count: number
}

export function DistributionBarChart({
  data,
  color = "#0d9488",
  /** Cuando hay muchas categorías cortas, ángulo del tick para que no se solapen. */
  angledTicks = false,
}: {
  data: BarDatum[]
  color?: string
  angledTicks?: boolean
}) {
  return (
    <div>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: angledTicks ? 24 : 4 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={{ stroke: "#cbd5e1" }}
            interval={0}
            angle={angledTicks ? -30 : 0}
            textAnchor={angledTicks ? "end" : "middle"}
            height={angledTicks ? 48 : 24}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "#64748b" }}
            tickLine={false}
            axisLine={false}
            width={32}
          />
          <Tooltip
            cursor={{ fill: "#f1f5f9" }}
            contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}
          />
          <Bar dataKey="count" radius={[4, 4, 0, 0]}>
            {data.map((entry) => (
              <Cell key={entry.label} fill={color} />
            ))}
          </Bar>
        </BarChart>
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
