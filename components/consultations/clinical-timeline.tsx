"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import type { HistorySource } from "@/lib/clinical/contracts"
import type { MedicalResult } from "@/lib/schemas/medical-result"
import { Button } from "@/components/ui/button"
type Item = HistorySource & { evolution: MedicalResult["observaciones"] }
export function ClinicalTimeline({ patientId }: { patientId: string }) {
  const [items, setItems] = useState<Item[]>([]),
    [page, setPage] = useState(0),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [more, setMore] = useState(true)
  async function load(p: number) {
    try {
      const r = await fetch(`/api/patients/${patientId}/timeline?page=${p}`, { cache: "no-store" })
      if (!r.ok) throw Error()
      const d = await r.json()
      setItems((old) =>
        p
          ? [...old, ...d.items.filter((x: Item) => !old.some((o) => o.consultationId === x.consultationId))]
          : d.items,
      )
      setMore(d.items.length === 20)
      setPage(p)
      setError("")
    } catch {
      setError("No se pudo consultar la evolución clínica.")
    }
  }
  useEffect(() => {
    void Promise.resolve().then(() => load(0))
  }, [patientId]) // eslint-disable-line react-hooks/exhaustive-deps
  const pair = items
    .filter((x) => selected.includes(x.consultationId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.consultationId.localeCompare(b.consultationId))
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="text-xl font-semibold">Timeline clínica y comparación</h2>
      <p>Seleccioná dos consultas para comparar sus fuentes. Una omisión no demuestra resolución.</p>
      {error && <p role="alert">{error}</p>}
      {items.map((x) => (
        <details key={x.consultationId}>
          <summary className="min-h-11">
            {x.date.slice(0, 10)} ·{" "}
            {x.kind === "structured" ? "Resultado médico" : "Fuente histórica incierta"}
          </summary>
          <Link className="underline" href={`/consultations/${x.consultationId}`}>
            Abrir consulta
          </Link>
          <p className="whitespace-pre-wrap break-words">{x.text}</p>
          <label className="block py-3">
            <input
              type="checkbox"
              checked={selected.includes(x.consultationId)}
              disabled={selected.length === 2 && !selected.includes(x.consultationId)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, x.consultationId]
                    : selected.filter((id) => id !== x.consultationId),
                )
              }
            />{" "}
            Comparar
          </label>
        </details>
      ))}
      {more && (
        <Button variant="outline" onClick={() => load(page + 1)}>
          Más consultas clínicas
        </Button>
      )}
      {pair.length === 2 && (
        <article className="space-y-3 border-t pt-3">
          <h3 className="font-semibold">Comparación de las dos consultas</h3>
          <div className="grid gap-4 md:grid-cols-2">
            {pair.map((x) => (
              <div key={x.consultationId}>
                <h4>
                  {x.date.slice(0, 10)} · {x.kind === "structured" ? "Resultado médico" : "Incierto"}
                </h4>
                <p className="whitespace-pre-wrap break-words">{x.text}</p>
              </div>
            ))}
          </div>
          <h4 className="font-semibold">Observaciones de la consulta anterior</h4>
          {pair[0].observations.map((o) => {
            const linked = pair[1].evolution.filter(
              (e) => e.referenciaConsulta === pair[0].consultationId && e.referenciaObservacion === o.id,
            )
            return (
              <p key={o.id}>
                {o.texto}:{" "}
                {linked.length
                  ? linked.map((x) => `${x.evolucion} — ${x.texto}`).join("; ")
                  : "No reevaluado"}
              </p>
            )
          })}
          {!pair[0].observations.length && <p>Sin observaciones estructuradas previas para comparar.</p>}
        </article>
      )}
    </section>
  )
}
