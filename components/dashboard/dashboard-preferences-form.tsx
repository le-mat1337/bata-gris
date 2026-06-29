"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  DASHBOARD_METRIC_CATALOG,
  DEFAULT_DASHBOARD_METRICS,
  type DashboardMetricKey,
} from "@/lib/dashboard/metrics"

/**
 * Formulario de configuración de métricas del dashboard del médico (Sesión 16).
 *
 * Cliente: mantiene la selección local (checkboxes), la persiste vía
 * `PATCH /api/dashboard/preferences` (sesión + RLS, sin service role) y avisa al
 * contenedor con la lista normalizada que devuelve el server. Sin contenido
 * clínico: solo claves de visualización.
 */

type SaveState = "idle" | "saving" | "saved" | "error"

export function DashboardPreferencesForm({
  enabled,
  onSaved,
}: {
  enabled: DashboardMetricKey[]
  onSaved: (next: DashboardMetricKey[]) => void
}) {
  const [selected, setSelected] = useState<Set<DashboardMetricKey>>(new Set(enabled))
  const [state, setState] = useState<SaveState>("idle")

  function toggle(key: DashboardMetricKey, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
    setState("idle")
  }

  function restoreDefaults() {
    setSelected(new Set(DEFAULT_DASHBOARD_METRICS))
    setState("idle")
  }

  async function save() {
    setState("saving")
    // Orden estable según el catálogo (no según orden de click).
    const enabledMetrics = DASHBOARD_METRIC_CATALOG.filter((m) => selected.has(m.key)).map((m) => m.key)
    try {
      const res = await fetch("/api/dashboard/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabledMetrics }),
      })
      if (!res.ok) {
        setState("error")
        return
      }
      const body = (await res.json()) as { enabledMetrics: DashboardMetricKey[] }
      setSelected(new Set(body.enabledMetrics))
      onSaved(body.enabledMetrics)
      setState("saved")
    } catch {
      setState("error")
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
      <div className="space-y-1">
        <p className="text-sm font-medium text-slate-800">Configurar métricas</p>
        <p className="text-xs text-slate-500">Elegí qué métricas querés ver en tu dashboard.</p>
      </div>

      <div className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
        {DASHBOARD_METRIC_CATALOG.map((metric) => {
          const id = `metric-${metric.key}`
          return (
            <div key={metric.key} className="flex items-center gap-2.5">
              <Checkbox
                id={id}
                checked={selected.has(metric.key)}
                onCheckedChange={(checked) => toggle(metric.key, checked === true)}
              />
              <Label htmlFor={id} className="cursor-pointer text-sm font-normal text-slate-700">
                {metric.label}
              </Label>
            </div>
          )
        })}

        {/* Pendiente documentado: distribución por patologías (fuera de alcance). */}
        <div className="flex items-center gap-2.5 opacity-60">
          <Checkbox id="metric-pathology" disabled aria-disabled />
          <Label htmlFor="metric-pathology" className="text-sm font-normal text-slate-500">
            Distribución por patologías — próximamente
          </Label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" onClick={save} disabled={state === "saving"}>
          {state === "saving" ? "Guardando…" : "Guardar"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={restoreDefaults}>
          Restaurar predeterminadas
        </Button>
        {state === "saved" ? <span className="text-xs text-emerald-600">Preferencias guardadas.</span> : null}
        {state === "error" ? (
          <span className="text-xs text-red-600">No se pudieron guardar. Probá de nuevo.</span>
        ) : null}
      </div>
    </div>
  )
}
