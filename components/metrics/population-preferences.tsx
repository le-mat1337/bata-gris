"use client"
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
    <details>
      <summary className="min-h-11 cursor-pointer">Elegir métricas visibles</summary>
      <fieldset disabled={busy} className="space-y-2">
        {POPULATION_KEYS.map((k) => (
          <label key={k} className="block">
            <input
              type="checkbox"
              checked={enabled.includes(k)}
              onChange={(e) =>
                setEnabled(e.target.checked ? [...enabled, k] : enabled.filter((x) => x !== k))
              }
            />{" "}
            {k}
          </label>
        ))}
        <Button onClick={() => save(enabled)}>Guardar selección</Button>
        <Button variant="outline" onClick={() => save([...POPULATION_KEYS])}>
          Adoptar selección recomendada
        </Button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
