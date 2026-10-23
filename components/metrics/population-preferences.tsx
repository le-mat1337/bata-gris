"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check } from "lucide-react"
import { BLOCK_LABELS, type MetricBlock } from "@/lib/metrics/clinical"
import { POPULATION_KEYS } from "@/lib/clinical/contracts"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"

const GROUPS: [string, MetricBlock[]][] = [
  ["Indicadores", ["cohorte", "triage", "diagnosticos", "seguimientos", "derivaciones", "visitas"]],
  ["Perfil de pacientes", ["edad", "cobertura", "genero"]],
]
const RECOMMENDED = POPULATION_KEYS.filter((k) => !["genero", "visitas"].includes(k))

/** «Personalizar» (rework L4): panel lateral con los bloques agrupados. Es una preferencia visual, no clínica. */
export function PopulationPreferences({ initial, open, onOpenChange }: { initial: string[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [enabled, setEnabled] = useState(initial),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    router = useRouter()
  async function save(values: string[]) {
    setBusy(true)
    try {
      const r = await fetch("/api/metrics/population-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: values }),
      })
      if (!r.ok) throw Error()
      setEnabled(values)
      setError("")
      onOpenChange(false)
      router.refresh()
    } catch {
      setError("No se pudo guardar la selección.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next)
      }}
    >
      <SheetContent side="right" overlayClassName="bg-[#1e293b66]" className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[440px]">
        <div className="shrink-0 border-b border-line px-5 py-4 pr-14">
          <SheetTitle className="text-section">Personalizar Métricas</SheetTitle>
          <SheetDescription className="text-body-sm text-ink-muted">Elegí qué bloques ver. Se guarda en tu cuenta y no cambia los datos.</SheetDescription>
        </div>
        <fieldset disabled={busy} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <legend className="sr-only">Bloques de Métricas</legend>
          {GROUPS.map(([title, keys]) => (
            <fieldset key={title} className="space-y-1">
              <legend className="mb-1 text-block">{title}</legend>
              {keys.map((k) => (
                <label key={k} className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-[var(--brand)]"
                    checked={enabled.includes(k)}
                    onChange={(e) => setEnabled(e.target.checked ? [...enabled, k] : enabled.filter((x) => x !== k))}
                  />
                  <span className="text-body-sm font-semibold">{BLOCK_LABELS[k]}</span>
                </label>
              ))}
            </fieldset>
          ))}
          {error && (
            <p role="alert" className="text-body-sm text-danger-ink">
              {error}
            </p>
          )}
        </fieldset>
        <div className="flex shrink-0 flex-wrap gap-2 border-t border-line px-5 py-4">
          <Button disabled={busy} onClick={() => save(enabled)}>
            <Check aria-hidden="true" />
            Guardar selección
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => save([...RECOMMENDED])}>
            Volver a la recomendada
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
