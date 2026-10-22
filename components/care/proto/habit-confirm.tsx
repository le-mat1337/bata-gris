"use client"
import { useEffect, useState } from "react"
import type { CareInstruction } from "@/lib/care/instructions"
import type { Occasion } from "@/lib/care/follow-up"
import { careDate } from "@/lib/care/datetime"
import { css } from "./css"
import { useToast } from "./shell"
import { DEFAULT_FOLLOW_ZONE, type FollowState, type Habit, type PreviewOccasion } from "./use-follow"

// CU-03: declarar un resultado o crear una organización compartida requiere una confirmación explícita
// que nombre la ocasión (o la zona y las próximas ocasiones). El toque del prototipo solo la abre.
const BOX = "margin-top:8px;padding:10px 12px;border-radius:8px;background:rgba(83,74,183,.07);font-size:0.8125rem;color:var(--text);line-height:1.45"
const ROW = "display:flex;gap:8px;margin-top:8px"

export function MarkConfirm({ habit, occasion, follow, onClose }: { habit: Habit; occasion: Occasion; follow: FollowState; onClose: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function confirm() {
    setBusy(true)
    try {
      await follow.declare(habit, occasion, "done")
      toast(`Registrado: ${occasion.label}`)
      await follow.reload()
      onClose()
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div role="group" aria-label="Confirmar registro" style={css(BOX)}>
      ¿Registrar «{occasion.label}» de hoy ({careDate(occasion.date)}, solo el día) como realizada, según declaración? No reemplaza una revisión médica.
      <div style={css(ROW)}>
        <button type="button" className="pill-ok" disabled={busy} style={css("border:none;cursor:pointer")} onClick={() => void confirm()}>
          Confirmar
        </button>
        <button type="button" className="pill-m" disabled={busy} style={css("border:none;cursor:pointer")} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

export function UndoConfirm({ habit, follow, onClose }: { habit: Habit; follow: FollowState; onClose: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const last = [...habit.today].reverse().find((o) => o.history[0]?.outcome === "done")
  async function confirm() {
    if (!last) return onClose()
    setBusy(true)
    try {
      await follow.declare(habit, last, null)
      toast("Registro de hoy retirado")
      await follow.reload()
      onClose()
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div role="group" aria-label="Retirar registro" style={css(BOX)}>
      ¿Retirar el registro de «{last?.label ?? "hoy"}»? La historia se conserva.
      <div style={css(ROW)}>
        <button type="button" className="pill-r" disabled={busy} style={css("border:none;cursor:pointer")} onClick={() => void confirm()}>
          sí, retirar
        </button>
        <button type="button" className="pill-m" disabled={busy} style={css("border:none;cursor:pointer")} onClick={onClose}>
          no
        </button>
      </div>
    </div>
  )
}

const ZONES = [
  ["America/Argentina/Tucuman", "Argentina · Tucumán"],
  ["America/Mexico_City", "México · Ciudad de México"],
  ["Europe/Madrid", "España · Madrid"],
  ["UTC", "UTC"],
]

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
    <div role="group" aria-label="Organizar como checklist diario" style={css(BOX)}>
      Organizar como checklist diario, compartido con el círculo. Es organización familiar: no modifica la pauta recibida.
      <label style={css("display:block;margin-top:8px")}>
        Zona horaria compartida
        <select className="inp" value={zone} disabled={busy} onChange={(e) => setZone(e.target.value)} style={css("margin-top:4px")}>
          {ZONES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {error && <div role="alert" style={css("margin-top:6px;color:var(--rose-t)")}>{error}</div>}
      {!preview && !error && <div role="status" style={css("margin-top:6px")}>Preparando las próximas ocasiones…</div>}
      {preview && (
        <ul style={css("margin:6px 0 0;padding-left:18px")} aria-label="Próximas ocasiones">
          {preview.slice(0, 7).map((o, i) => (
            <li key={i}>
              {careDate(o.date)} · {o.label}
              {o.anomaly ? " · cancelada: hora ambigua o inexistente" : ""}
            </li>
          ))}
        </ul>
      )}
      <div style={css(ROW)}>
        <button type="button" className="pill-ok" disabled={busy || !preview} style={css("border:none;cursor:pointer")} onClick={() => void confirm()}>
          Confirmar organización
        </button>
        <button type="button" className="pill-m" disabled={busy} style={css("border:none;cursor:pointer")} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
