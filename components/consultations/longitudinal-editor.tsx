"use client"
import { useEffect, useState } from "react"
import type { ContextSnapshot } from "@/lib/clinical/contracts"
import type { MedicalResult } from "@/lib/schemas/medical-result"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
export function LongitudinalEditor({
  id,
  value,
  onChange,
}: {
  id: string
  value: MedicalResult["observaciones"]
  onChange: (v: MedicalResult["observaciones"]) => void
}) {
  const [context, setContext] = useState<ContextSnapshot | null>(null),
    [error, setError] = useState("")
  useEffect(() => {
    fetch(`/api/consultations/${id}/context`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error()
        setContext((await r.json()).context)
      })
      .catch(() => setError("No se pudieron cargar las referencias seleccionadas."))
  }, [id])
  const references =
    context?.sources.flatMap((s) =>
      s.observations.map((o) => ({ ...o, consultationId: s.consultationId, date: s.date })),
    ) ?? []
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">Evolución declarada por el médico</h3>
      <p>
        La omisión de una observación significa no reevaluado. Persistencia y resolución requieren una
        referencia seleccionada para este análisis.
      </p>
      {error && <p role="alert">{error}</p>}
      {value.map((o) => (
        <div className="space-y-2 rounded border p-2" key={o.id}>
          <label>
            Observación
            <Textarea
              maxLength={2000}
              value={o.texto}
              onChange={(e) =>
                onChange(value.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)))
              }
            />
          </label>
          <label>
            Evolución
            <select
              className="block w-full border p-2"
              value={o.evolucion}
              onChange={(e) =>
                onChange(
                  value.map((x) =>
                    x.id === o.id
                      ? {
                          ...x,
                          evolucion: e.target.value as "nuevo",
                          referenciaConsulta: null,
                          referenciaObservacion: null,
                        }
                      : x,
                  ),
                )
              }
            >
              <option value="nuevo">Nuevo</option>
              <option value="persistente">Persistente</option>
              <option value="resuelto">Resuelto</option>
            </select>
          </label>
          {o.evolucion !== "nuevo" && (
            <label>
              Referencia seleccionada
              <select
                className="block w-full border p-2"
                value={`${o.referenciaConsulta ?? ""}/${o.referenciaObservacion ?? ""}`}
                onChange={(e) => {
                  const [c, r] = e.target.value.split("/")
                  onChange(
                    value.map((x) =>
                      x.id === o.id
                        ? { ...x, referenciaConsulta: c || null, referenciaObservacion: r || null }
                        : x,
                    ),
                  )
                }}
              >
                <option value="/">Elegir referencia</option>
                {references.map((r) => (
                  <option key={`${r.consultationId}/${r.id}`} value={`${r.consultationId}/${r.id}`}>
                    {r.date.slice(0, 10)} · {r.texto}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => onChange(value.filter((x) => x.id !== o.id))}
          >
            Quitar observación
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={value.length >= 100}
        onClick={() =>
          onChange([
            ...value,
            {
              id: crypto.randomUUID(),
              referenciaConsulta: null,
              referenciaObservacion: null,
              evolucion: "nuevo",
              texto: "",
            },
          ])
        }
      >
        Agregar observación
      </Button>
    </section>
  )
}
