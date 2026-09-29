"use client"
import { BLOCK_LABELS, type MetricBlock } from "@/lib/metrics/clinical"
import { SlidersHorizontal } from "lucide-react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { POPULATION_KEYS } from "@/lib/clinical/contracts"
import { Button } from "@/components/ui/button"
export function PopulationPreferences({ initial }: { initial: string[] }) {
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
      router.refresh()
    } catch {
      setError("No se pudo guardar la selección.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="tone-analysis relative rounded-lg border border-border bg-white p-3 text-foreground">
      <summary className="flex cursor-pointer items-center gap-2 text-sm">
        <SlidersHorizontal className="h-4 w-4" />
        Personalizar
      </summary>
      <fieldset disabled={busy} className="mt-4 space-y-3">
        {POPULATION_KEYS.map((k) => (
          <label key={BLOCK_LABELS[k as MetricBlock]} className="block">
            <input
              type="checkbox"
              className="accent-violet-700"
              checked={enabled.includes(k)}
              onChange={(e) =>
                setEnabled(e.target.checked ? [...enabled, k] : enabled.filter((x) => x !== k))
              }
            />{" "}
            {BLOCK_LABELS[k as MetricBlock]}
          </label>
        ))}
        <Button tone="success" onClick={() => save(enabled)}>Guardar selección</Button>
        <Button
          variant="outline"
          onClick={() => save(POPULATION_KEYS.filter((k) => !["genero", "visitas"].includes(k)))}
        >
          Adoptar selección recomendada
        </Button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
