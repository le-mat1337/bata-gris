"use client"
import { useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CareInstruction } from "@/lib/care/instructions"
import { deliveryLabels } from "@/lib/care/deliveries"
import { CareFollowUp } from "../follow-up-panel"
import { CareReminders } from "../reminders-panel"
import { instructionTitle } from "../instruction-summary"
import { css } from "./css"
import { useToast } from "./shell"
import type { FollowState, Habit } from "./use-follow"

// habColorAdherencia (8698). El amarillo #F0C060 queda a 1,4:1; se usa el mismo tono a ≥3:1.
const color = (pct: number) => (pct >= 80 ? "var(--green-t)" : pct >= 50 ? "#9A6B12" : "var(--rose-t)")

function habitName(h: Habit, records: CareInstruction[] | null) {
  const r = records?.find((x) => x.id === h.schedule.instructionId)
  if (!r) return h.schedule.name
  return r.current.professionalSource ? (r.current.content.receivedText ?? deliveryLabels[r.current.professionalSource.field]) : r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content)) : instructionTitle(r.current.content)
}

function HabitCard({ habit, name, professional, follow, enabled }: { habit: Habit; name: string; professional: string | null; follow: FollowState; enabled: boolean }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState(false)
  const marcado = habit.doneToday
  async function toggle() {
    if (busy || !enabled) return
    if (marcado) {
      setUndo(true)
      return
    }
    if (!habit.next) {
      toast("No hay una ocasión de hoy para registrar")
      return
    }
    setBusy(true)
    try {
      await follow.declare(habit, habit.next, "done")
      toast("Registrado como hecho hoy")
      await follow.reload()
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function confirmUndo() {
    const last = [...habit.today].reverse().find((o) => o.history[0]?.outcome === "done")
    setUndo(false)
    if (!last) return
    setBusy(true)
    try {
      await follow.declare(habit, last, null)
      toast("Registro de hoy retirado")
      await follow.reload()
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const adh = habit.adherence,
    c = color(adh)
  return (
    <div className="card c-dark" style={css("margin-bottom:8px")} id={`hab-card-${habit.schedule.id}`}>
      <div style={css("display:flex;align-items:center;gap:10px;margin-bottom:6px")}>
        <button
          type="button"
          onClick={() => void toggle()}
          disabled={busy || !enabled}
          aria-pressed={marcado}
          aria-label={marcado ? `${name}: hecho hoy` : `Marcar ${name} como hecho hoy`}
          style={css(
            `width:26px;height:26px;border-radius:50%;border:2px solid ${marcado ? "var(--green-t)" : "var(--border)"};background:${marcado ? "rgba(60,180,100,.18)" : "transparent"};display:flex;align-items:center;justify-content:center;font-size:1rem;cursor:pointer;flex-shrink:0;padding:0;color:var(--green-t)`,
          )}
        >
          {marcado ? "✓" : ""}
        </button>
        <div style={css("flex:1")}>
          <div style={css("font-size:0.9375rem;font-weight:500;color:var(--text)")}>{name}</div>
          <div style={css("font-size:0.75rem;color:var(--muted)")}>
            {professional ? `${professional} · ` : ""}racha: {habit.streak} día{habit.streak === 1 ? "" : "s"}
          </div>
        </div>
        <div style={css("text-align:right")}>
          <div style={{ ...css("font-size:1rem;font-weight:600"), color: c }}>{adh}%</div>
          <div style={css("font-size:0.625rem;color:var(--muted)")}>adherencia</div>
        </div>
      </div>
      <div className="m-track">
        <div className="m-fill" style={{ width: `${adh}%`, background: c }} />
      </div>
      {undo && (
        <div style={css("display:flex;gap:8px;align-items:center;margin-top:8px;font-size:0.8125rem;color:var(--muted)")}>
          ¿Deshacer el registro de hoy?
          <button type="button" className="pill-r" style={css("border:none;cursor:pointer")} onClick={() => void confirmUndo()}>
            sí, deshacer
          </button>
          <button type="button" className="pill-m" style={css("border:none;cursor:pointer")} onClick={() => setUndo(false)}>
            no
          </button>
        </div>
      )}
    </div>
  )
}

export function Habits({
  patient,
  follow,
  records,
  enabled,
  onDenied,
  activo,
}: {
  patient: CarePatientSummary
  follow: FollowState
  records: CareInstruction[] | null
  enabled: boolean
  onDenied: () => void
  activo: string | null
}) {
  const [advanced, setAdvanced] = useState(false)
  const habits = follow.habits ?? []
  const totalApplicable = habits.reduce((a, h) => a + h.applicable, 0)
  const general = totalApplicable ? Math.round((100 * habits.reduce((a, h) => a + h.done, 0)) / totalApplicable) : 0
  return (
    <div className="gap">
      <div className="slabel slabel-familiar">hábitos de seguimiento ✅</div>
      <div id="habitos-lista">
        {follow.error && (
          <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
            <div className="as">
              {follow.error}{" "}
              <button type="button" onClick={() => void follow.reload()} style={css("background:none;border:none;color:var(--rose-t);text-decoration:underline;cursor:pointer")}>
                reintentar
              </button>
            </div>
          </div>
        )}
        {follow.habits && habits.length === 0 && (
          <div className="card c-dark" style={css("font-size:0.8125rem;color:var(--muted)")}>
            Cuando cargues indicaciones de un turno con &quot;convertir en checklist&quot;, van a aparecer acá para tildar día a día.
          </div>
        )}
        {habits.length > 0 && (
          <>
            <button
              type="button"
              id="hab-voz-btn"
              onClick={() => setAdvanced((v) => !v)}
              style={css(
                "width:100%;background:rgba(83,74,183,.08);border:1px solid rgba(83,74,183,.25);border-radius:8px;padding:10px;font-size:0.8125rem;color:#534AB7;cursor:pointer;font-family:inherit;margin-bottom:8px;display:flex;align-items:center;justify-content:center;gap:6px",
              )}
            >
              🎙️ Decir qué se cumplió hoy
            </button>
            <div className="card c-dark" style={css("margin-bottom:10px")}>
              <div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:6px")}>
                <span style={css("font-size:0.9375rem;font-weight:500;color:var(--text)")}>Adherencia general{activo ? ` · ${activo}` : ""}</span>
                <span style={{ ...css("font-size:1.0625rem;font-weight:600"), color: color(general) }}>{general}%</span>
              </div>
              <div className="m-track">
                <div className="m-fill" style={{ width: `${general}%`, background: color(general) }} />
              </div>
              <div style={css("font-size:0.75rem;color:var(--muted);margin-top:6px")}>
                {habits.length} {habits.length === 1 ? "indicación" : "indicaciones"} en seguimiento
              </div>
            </div>
            {habits.map((h) => {
              const r = records?.find((x) => x.id === h.schedule.instructionId)
              return <HabitCard key={h.schedule.id} habit={h} name={habitName(h, records)} professional={r?.current.content.professional ?? null} follow={follow} enabled={enabled} />
            })}
          </>
        )}
      </div>
      {advanced && (
        <div className="proto-legacy" style={css("margin-top:8px")}>
          <CareFollowUp patient={patient} enabled={enabled} onDenied={onDenied} instructions={records ?? []} />
        </div>
      )}
      <details style={css("margin-top:6px;font-size:0.75rem;color:var(--muted2)")}>
        <summary style={css("cursor:pointer")}>🔔 avisos de estos hábitos</summary>
        <div className="proto-legacy">
          <CareReminders patient={patient} enabled={enabled} onDenied={onDenied} />
        </div>
      </details>
    </div>
  )
}
