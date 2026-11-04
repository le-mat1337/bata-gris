"use client"

import { useState, useTransition } from "react"
import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { marcarVista } from "@/app/admin/web/actions"

export type WebConsulta = {
  id: string
  perfil: "profesional" | "familiar" | "empresa"
  nombre: string
  contacto: string
  datos: Record<string, string>
  mensaje: string | null
  when: string
}
const PERFIL: Record<WebConsulta["perfil"], string> = { profesional: "Profesional", familiar: "Familiar", empresa: "Empresa" }

/** Consultas de la landing sin ver. «Marcar como vista» la saca de la lista; el aviso ya llegó por mail. */
export function WebConsultas({ consultas }: { consultas: WebConsulta[] | null }) {
  const [vistas, setVistas] = useState<string[]>([])
  const [error, setError] = useState(false)
  const [pendiente, startTransition] = useTransition()
  const visibles = consultas?.filter((c) => !vistas.includes(c.id)) ?? null
  const marcar = (id: string) =>
    startTransition(async () => {
      const r = await marcarVista(id)
      setError(!r.ok)
      if (r.ok) setVistas((v) => [...v, id])
    })
  return (
    <section aria-labelledby="web-consultas" className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <h2 id="web-consultas" className="text-section">
            Consultas de la web
          </h2>
          {visibles && <span className="tag tone-neutral tabular-nums">{visibles.length}</span>}
        </div>
        <p className="text-body-sm text-ink-muted">Lo que llegó desde el formulario de labatagris.com. También llega por mail a info@labatagris.com. Se borran solas a los 12 meses.</p>
      </div>
      {error && (
        <p role="alert" className="text-body-sm">
          No pudimos marcarla como vista. Probá de nuevo.
        </p>
      )}
      {visibles === null ? (
        <p role="alert" className="text-body-sm">
          No pudimos cargar las consultas. Recargá para reintentar.
        </p>
      ) : visibles.length === 0 ? (
        <p className="text-body-sm text-ink-muted">No hay consultas sin ver.</p>
      ) : (
        <ul className="divide-y divide-line">
          {visibles.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="tag tone-neutral">{PERFIL[c.perfil]}</span>
                  <span className="break-words text-body font-semibold">{c.nombre}</span>
                </p>
                <p className="break-all text-body-sm">{c.contacto}</p>
                {Object.keys(c.datos).length > 0 && (
                  <dl className="grid gap-x-3 text-body-sm sm:grid-cols-[auto_1fr]">
                    {Object.entries(c.datos).map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-ink-muted">{k}</dt>
                        <dd className="break-words">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {c.mensaje && <p className="whitespace-pre-wrap break-words text-body-sm">{c.mensaje}</p>}
                <p className="text-meta text-ink-muted">Llegó {c.when}</p>
              </div>
              <Button variant="outline" disabled={pendiente} onClick={() => marcar(c.id)}>
                <Check aria-hidden="true" />
                Marcar como vista<span className="sr-only"> ({c.nombre})</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
