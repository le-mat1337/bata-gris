"use client"
import { useEffect, useState } from "react"
import type { CareInstruction } from "@/lib/care/instructions"
import { careDate } from "@/lib/care/datetime"
import { useToast } from "./shell"
import { DEFAULT_FOLLOW_ZONE, type FollowState, type PreviewOccasion } from "./use-follow"

// CU-03: crear una organización compartida requiere una confirmación explícita con la zona y las
// próximas ocasiones. Declarar una ocasión se confirma en sections/today.tsx.

const ZONES = [
  ["America/Argentina/Tucuman", "Argentina · Tucumán"],
  ["America/Mexico_City", "México · Ciudad de México"],
  ["Europe/Madrid", "España · Madrid"],
  ["UTC", "UTC"],
]

/** Zona legible: la de la lista, o «País · Ciudad» a partir del identificador IANA. */
export function zoneLabel(zone: string) {
  const known = ZONES.find(([value]) => value === zone)?.[1]
  if (known) return known
  const parts = zone.split("/").slice(1).map((p) => p.replace(/_/g, " "))
  return parts.length ? parts.join(" · ") : zone
}

export function ChecklistConfirm({ record, follow, onDone, onCancel }: { record: CareInstruction; follow: FollowState; onDone: () => void; onCancel: () => void }) {
  const toast = useToast()
  const [zone, setZone] = useState(DEFAULT_FOLLOW_ZONE)
  const [preview, setPreview] = useState<PreviewOccasion[] | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const { previewDaily } = follow
  useEffect(() => {
    let current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the preview belongs to the zone shown.
    setPreview(null)
    setError("")
    previewDaily(record, zone)
      .then((o) => current && setPreview(o))
      .catch((e) => current && setError((e as Error).message))
    return () => {
      current = false
    }
    // Same instruction version and zone: polling reloads must not restart the preview.
  }, [record.id, record.current.version, zone, previewDaily]) // eslint-disable-line react-hooks/exhaustive-deps
  async function confirm() {
    setBusy(true)
    try {
      await follow.activateDaily(record, zone)
      toast("Organizado como checklist diario")
      await follow.reload()
      onDone()
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div role="group" aria-label="Organizar como checklist diario" className="space-y-4 rounded-2xl bg-care-purple-soft p-4">
      <p className="text-[0.9375rem]">Se arma un checklist diario compartido con el círculo. Es organización familiar: no modifica la pauta recibida.</p>
      <div>
        <label className="cuidado-label" htmlFor={`zona-${record.id}`}>
          Zona horaria compartida
        </label>
        <select id={`zona-${record.id}`} className="cuidado-field" value={zone} disabled={busy} onChange={(e) => setZone(e.target.value)} aria-describedby={`zona-${record.id}-ayuda`}>
          {ZONES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <p id={`zona-${record.id}-ayuda`} className="cuidado-hint mt-1.5">
          Todos los integrantes ven las mismas ocasiones, en esta zona.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-care-danger-ink">
          {error}
        </p>
      )}
      {!preview && !error && (
        <p role="status" className="text-care-muted">
          Preparando las próximas ocasiones…
        </p>
      )}
      {preview && (
        <div>
          <p className="font-medium">Próximas ocasiones</p>
          <ul className="mt-1 divide-y divide-care-line" aria-label="Próximas ocasiones">
            {preview.slice(0, 7).map((o, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{careDate(o.date)}</span>
                <span className="text-care-muted">
                  {o.label}
                  {o.anomaly ? " · cancelada: hora ambigua o inexistente" : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="cuidado-btn min-h-11 px-4 text-[0.9375rem]" disabled={busy || !preview} onClick={() => void confirm()}>
          {busy ? "Guardando…" : "Confirmar organización"}
        </button>
        <button type="button" className="cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
