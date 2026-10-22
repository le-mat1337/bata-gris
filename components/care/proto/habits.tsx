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
import { MarkConfirm, UndoConfirm } from "./habit-confirm"

// La barra mide ocasiones con registro, no cumplimiento (CU-03): un solo tono neutro, sin porcentaje.
const BAR = "var(--purple-t)"
const ratio = (done: number, applicable: number) => (applicable ? Math.round((100 * done) / applicable) : 0)

function habitName(h: Habit, records: CareInstruction[] | null) {
  const r = records?.find((x) => x.id === h.schedule.instructionId)
  if (!r) return h.schedule.name
  return r.current.professionalSource ? (r.current.content.receivedText ?? deliveryLabels[r.current.professionalSource.field]) : r.current.content.kind === "general" ? (r.current.content.receivedText ?? instructionTitle(r.current.content)) : instructionTitle(r.current.content)
}

function HabitCard({ habit, name, professional, follow, enabled }: { habit: Habit; name: string; professional: string | null; follow: FollowState; enabled: boolean }) {
  const toast = useToast()
  const [open, setOpen] = useState<"mark" | "undo" | null>(null)
  const marcado = habit.doneToday
  function toggle() {
    if (!enabled) return
    if (marcado) return setOpen("undo")
    if (!habit.next) return toast("No hay una ocasión de hoy para registrar", "info")
    setOpen("mark")
  }
  return (
    <div className="card c-dark" style={css("margin-bottom:8px")} id={`hab-card-${habit.schedule.id}`}>
      <div style={css("display:flex;align-items:center;gap:10px;margin-bottom:6px")}>
        <button
          type="button"
          onClick={toggle}
          disabled={!enabled}
          aria-pressed={marcado}
          aria-expanded={open !== null}
          aria-label={marcado ? `${name}: registrado hoy` : `Registrar ${habit.next?.label ?? "la ocasión de hoy"} de ${name}`}
          style={css(
            `width:26px;height:26px;border-radius:50%;border:2px solid ${marcado ? "var(--green-t)" : "var(--border)"};background:${marcado ? "rgba(60,180,100,.18)" : "transparent"};display:flex;align-items:center;justify-content:center;font-size:1rem;cursor:pointer;flex-shrink:0;padding:0;color:var(--green-t)`,
          )}
        >
          {marcado ? "✓" : ""}
        </button>
        <div style={css("flex:1")}>
          <div style={css("font-size:0.9375rem;font-weight:500;color:var(--text)")}>{name}</div>
          <div style={css("font-size:0.75rem;color:var(--muted)")}>
            {professional ? `${professional} · ` : ""}
            {habit.streak > 0 ? `${habit.streak} día${habit.streak === 1 ? "" : "s"} seguidos con registro` : "sin días seguidos con registro"}
          </div>
        </div>
        <div style={css("text-align:right")}>
          <div style={css("font-size:0.9375rem;font-weight:600;color:var(--text)")}>
            {habit.done} de {habit.applicable}
          </div>
          <div style={css("font-size:0.625rem;color:var(--muted)")}>con registro</div>
        </div>
      </div>
      <div className="m-track">
        <div className="m-fill" style={{ width: `${ratio(habit.done, habit.applicable)}%`, background: BAR }} />
      </div>
      {open === "mark" && habit.next && <MarkConfirm habit={habit} occasion={habit.next} follow={follow} onClose={() => setOpen(null)} />}
      {open === "undo" && <UndoConfirm habit={habit} follow={follow} onClose={() => setOpen(null)} />}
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
  const totalDone = habits.reduce((a, h) => a + h.done, 0)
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
                <span style={css("font-size:0.9375rem;font-weight:500;color:var(--text)")}>Registro general{activo ? ` · ${activo}` : ""}</span>
                <span style={css("font-size:0.9375rem;font-weight:600;color:var(--text)")}>
                  {totalDone} de {totalApplicable} ocasiones
                </span>
              </div>
              <div className="m-track">
                <div className="m-fill" style={{ width: `${ratio(totalDone, totalApplicable)}%`, background: BAR }} />
              </div>
              <div style={css("font-size:0.75rem;color:var(--muted);margin-top:6px")}>
                {habits.length} {habits.length === 1 ? "indicación" : "indicaciones"} en seguimiento. Cuenta declaraciones registradas:
                sin registro no significa no realizada.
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
