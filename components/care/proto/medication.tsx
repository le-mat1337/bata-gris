"use client"
import { useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { frequencies, type CareInstruction, type InstructionDetail } from "@/lib/care/instructions"
import { deliveryLabels } from "@/lib/care/deliveries"
import { InstructionEditor, type EditorSaved, type EditorTarget } from "../instruction-editor"
import { CareInstructionIntake } from "../instruction-intake"
import { InstructionSummary, actionLabels, calendar, instructionTitle, stateLabels, timestamp } from "../instruction-summary"
import { ProfessionalNote } from "../professional-source"
import { CareProvenance } from "../provenance"
import { css } from "./css"
import { Acc, useToast } from "./shell"
import type { InstructionsState } from "./use-instructions"
import type { FollowState, Habit } from "./use-follow"
import { useCircleItems, type CircleItemsState } from "./items"
import { firstName } from "./people"

const MOMENT_ICON: [RegExp, string][] = [
  [/mañana/i, "🌅"],
  [/mediod[ií]a/i, "🍽️"],
  [/tarde/i, "☀️"],
  [/noche/i, "🌙"],
  [/comida/i, "🥘"],
  [/ayunas/i, "💧"],
]
const medIcon = (moment: string | null | undefined) => MOMENT_ICON.find(([r]) => moment && r.test(moment))?.[1] ?? "💊"
// renderIndicaciones (3971): ícono por palabras de la indicación.
const indIcon = (t: string) => {
  const l = t.toLowerCase()
  return l.includes("caminat") || l.includes("ejercic") ? "🚶" : l.includes("dieta") || l.includes("sal") || l.includes("comid") ? "🍽️" : l.includes("medic") || l.includes("past") ? "💊" : "📋"
}
const shortDate = (v: string | null) => (v ? new Date(v + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" }) : "")

export function professionalsOf(records: CareInstruction[] | null) {
  return [...new Set((records ?? []).map((r) => r.current.content.professional).filter((p): p is string => Boolean(p)))]
}

/* Pliegue «ver detalle»: procedencia, versiones, historia y escucha (sin equivalente visual en el HTML). */
function DetailFold({ record, patient, state, enabled, onDenied, onCorrect }: { record: CareInstruction; patient: CarePatientSummary; state: InstructionsState; enabled: boolean; onDenied: () => void; onCorrect?: () => void }) {
  const [detail, setDetail] = useState<InstructionDetail | null>(null)
  const [error, setError] = useState("")
  const c = record.current
  return (
    <details
      className="proto-detail"
      style={css("margin-top:8px;font-size:0.75rem;color:var(--muted)")}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && !detail)
          state
            .readDetail(record.id)
            .then(setDetail)
            .catch((x) => setError((x as Error).message))
      }}
    >
      <summary style={css("cursor:pointer;color:var(--muted2)")}>ver detalle</summary>
      <div style={css("margin-top:6px;line-height:1.5")}>
        <div>
          {stateLabels[c.state]} · {record.origin === "professional_delivery" ? "Procedencia profesional verificada" : "Carga familiar revisada"}
        </div>
        <div>
          {record.origin === "professional_delivery" ? "Publicó" : "Profesional declarado"}: {c.content.professional || "No informado"}
        </div>
        <div>
          Fuente: {c.content.source || "No informada"} · Fecha: {calendar(c.content.indicationDate)}
        </div>
        <div>
          Revisó {c.reviewer.name} · v{c.version}
        </div>
        {record.deliveryStatus && record.deliveryStatus.state !== "available" && (
          <div className="abar a-rose" style={css("margin-top:6px")}>
            <div className="as">Fuente {record.deliveryStatus.state === "withdrawn" ? "retirada" : "reemplazada"}. No indica suspender el tratamiento. Revisá «última consulta».</div>
          </div>
        )}
        {onCorrect && c.state !== "archived" && (
          <button type="button" onClick={onCorrect} style={css("margin-top:6px;background:none;border:none;padding:0;color:var(--purple-t);text-decoration:underline;cursor:pointer;font-size:0.75rem")}>
            corregir carga
          </button>
        )}
        {error && <div role="alert">{error}</div>}
        {detail && (
          <div style={css("margin-top:8px")}>
            {detail.origin === "professional_delivery" ? (
              <ProfessionalNote circleId={patient.circleId} instructionId={detail.id} revision={detail.current} enabled={enabled} onDenied={onDenied} onSaved={() => void state.reload()} />
            ) : (
              <CareProvenance target="instruction" id={detail.id} />
            )}
            {detail.current.attachment && (
              <button type="button" className="care-small-button" onClick={() => state.download(detail.current).catch((x) => setError((x as Error).message))}>
                📎 {detail.current.attachment.name}
              </button>
            )}
            <div style={css("margin-top:6px")}>
              Creó {detail.creator.name} · {timestamp(detail.creator.at)}
            </div>
            {detail.revisions.map((r) => (
              <details key={r.version} style={css("margin-top:4px")}>
                <summary style={css("cursor:pointer")}>
                  Versión {r.version} · {actionLabels[r.action]} · {r.reviewer.name} · {timestamp(r.reviewer.at)}
                </summary>
                {r.reason && <p className="care-literal">Cambio informado: {r.reason}</p>}
                <InstructionSummary content={r.content} revision={r} />
              </details>
            ))}
          </div>
        )}
      </div>
    </details>
  )
}

const PILL = "border-radius:6px;font-size:0.75rem;cursor:pointer;padding:3px 8px;font-family:inherit"
// Colores de medCargar (9625-9626) con el mismo tono a ≥3:1.
const PILL_PAUSE = `background:rgba(186,117,23,.12);border:1px solid rgba(186,117,23,.3);color:#9A6B12;${PILL}`
const PILL_RESUME = `background:rgba(99,153,34,.15);border:1px solid rgba(99,153,34,.3);color:#4F7A16;${PILL}`
const PILL_REMOVE = `background:rgba(163,45,45,.1);border:1px solid rgba(163,45,45,.25);color:#B23A3A;${PILL}`

function MedicationCard({ record, patient, state, notas, enabled, onDenied, onEdit }: { record: CareInstruction; patient: CarePatientSummary; state: InstructionsState; notas: CircleItemsState; enabled: boolean; onDenied: () => void; onEdit: (t: EditorTarget) => void }) {
  const c = record.current,
    m = c.content.medication
  const suspended = c.state === "suspended"
  const days = m?.durationDays ? `${m.durationDays} días` : null
  const freq = m?.frequency === "custom" ? m.customFrequency : m?.frequency ? frequencies[m.frequency].toLowerCase() : null
  const dose = [m?.dose, m?.unit].filter(Boolean).join(" ") || null
  const sub = [freq, dose, m?.moment, days].filter(Boolean).join(" · ")
  const title = c.professionalSource ? deliveryLabels[c.professionalSource.field] : instructionTitle(c.content)
  // Notas por rol (🩷 familiar / 🤍 cuidadora). Sin notas por rol, se muestra la nota compartida anterior.
  const roleNotes = (notas.items ?? []).filter((i) => i.data.instructionId === record.id && String(i.data.texto ?? "").trim())
  const legacy = c.content.note ? { text: c.content.note, author: c.noteAuthor } : c.familyNote ? { text: c.familyNote.text, author: c.familyNote.author } : null
  const notes = roleNotes.length
    ? (["paciente", "cuidador"] as const).flatMap((rol) => roleNotes.filter((i) => i.data.rol === rol).map((i) => ({ text: String(i.data.texto), patient: rol === "paciente", who: i.updater.name })))
    : legacy
      ? [{ text: legacy.text, patient: legacy.author?.name.trim().toLowerCase() === patient.name.trim().toLowerCase(), who: legacy.author?.name ?? "" }]
      : []
  const note = notes.length > 0
  return (
    <div className="card" style={{ ...css("margin-bottom:8px"), opacity: suspended ? 0.65 : 1 }}>
      <div style={css("padding:2px 0")}>
        <div className="li" style={css(`padding:0;border-bottom:${note ? "1px solid rgba(20,15,35,.05)" : "none"};padding-bottom:${note ? "10px" : "0"}`)}>
          <div className="li-ico" style={{ background: suspended ? "rgba(20,15,35,.06)" : "rgba(60,160,100,.12)" }} aria-hidden="true">
            {suspended ? "⏸️" : c.professionalSource ? "📋" : medIcon(m?.moment)}
          </div>
          <div className="li-body">
            <div className="li-title" style={suspended ? css("text-decoration:line-through;color:var(--muted)") : undefined}>
              {title}
            </div>
            {(sub || c.professionalSource) && <div className="li-sub">{c.professionalSource ? c.content.receivedText : sub}</div>}
            {c.content.professional && (
              <div className="li-sub" style={css("color:var(--muted2)")}>
                indicado por {c.content.professional}
              </div>
            )}
            {suspended && <div style={css("font-size:0.75rem;color:#9A6B12;margin-top:2px")}>⏸ suspendido</div>}
          </div>
          {c.state !== "archived" && (
            <div style={css("display:flex;flex-direction:column;gap:4px;align-items:flex-end")}>
              <button type="button" disabled={!enabled} onClick={() => onEdit({ kind: "medication", record, action: suspended ? "resume" : "suspend" })} style={css(suspended ? PILL_RESUME : PILL_PAUSE)}>
                {suspended ? "reanudar" : "pausar"}
              </button>
              <button type="button" disabled={!enabled} onClick={() => onEdit({ kind: "medication", record, action: "archive" })} style={css(PILL_REMOVE)}>
                sacar
              </button>
            </div>
          )}
        </div>
        {notes.map((n, i) => (
          <div key={i} style={css(n.patient ? "margin-top:8px;padding:6px 10px;background:rgba(212,83,126,.06);border-radius:6px" : "margin-top:6px;padding:6px 10px;background:rgba(20,15,35,.04);border-radius:6px")}>
            <span style={css(n.patient ? "font-size:0.6875rem;color:#C2457F" : "font-size:0.6875rem;color:rgba(20,15,35,.48)")} title={n.who}>
              {n.patient ? "🩷 familiar" : `🤍 ${n.who ? firstName(n.who) : "cuidado"}`}
            </span>
            <div className="care-literal" style={css("font-size:0.8125rem;color:rgba(20,15,35,.6);margin-top:2px;line-height:1.4")}>
              {n.text}
            </div>
          </div>
        ))}
        <DetailFold record={record} patient={patient} state={state} enabled={enabled} onDenied={onDenied} onCorrect={record.origin === "manual_family" ? () => onEdit({ kind: "medication", record, action: "correct" }) : undefined} />
      </div>
    </div>
  )
}

export function MedicationAcc({
  patient,
  state,
  enabled,
  onDenied,
  open,
  onToggle,
}: {
  patient: CarePatientSummary
  state: InstructionsState
  enabled: boolean
  onDenied: () => void
  open: boolean
  onToggle: (value?: boolean) => void
}) {
  const [editor, setEditor] = useState<EditorTarget | null>(null)
  const toast = useToast()
  const notas = useCircleItems(patient, "nota_rol", enabled)
  const rol = patient.role === "patient" ? "paciente" : "cuidador"
  const noteOf = (id: string | undefined, r: string) => (id ? (notas.items ?? []).find((i) => i.data.instructionId === id && i.data.rol === r) : undefined)
  const list = (state.records ?? []).filter((r) => r.current.content.kind === "medication" && r.current.state !== "archived")
  return (
    <Acc
      id="acc-medicacion"
      label="medicación del familiar 💊"
      open={open}
      onToggle={() => onToggle()}
      add={
        <button
          type="button"
          disabled={!enabled}
          onClick={(e) => {
            e.stopPropagation()
            onToggle(true)
            setEditor({ kind: "medication", action: "create" })
          }}
          style={css("background:rgba(20,15,35,.07);border:1px solid rgba(20,15,35,.12);color:var(--muted);border-radius:var(--rs);padding:4px 10px;font-family:'DM Sans',sans-serif;font-size:0.8125rem;cursor:pointer")}
        >
          + agregar
        </button>
      }
    >
      {editor && (
        <InstructionEditor
          key={`${editor.record?.id ?? "new"}:${editor.action}`}
          target={editor}
          patient={patient}
          enabled={enabled}
          professionals={professionalsOf(state.records)}
          otherNote={String(noteOf(editor.record?.id, rol === "paciente" ? "cuidador" : "paciente")?.data.texto ?? "") || null}
          onDenied={onDenied}
          onCancel={() => setEditor(null)}
          onSaved={async (s: EditorSaved) => {
            setEditor(null)
            toast(s.action === "create" ? "Medicamento guardado" : s.action === "archive" ? "Medicamento sacado de la lista" : s.action === "suspend" ? "Medicamento pausado" : "Cambio guardado")
            void state.reload()
            // La nota propia también queda como nota de su rol (la compartida sigue en la indicación).
            if ((s.action === "create" || s.action === "correct") && (s.note ?? "") !== String(noteOf(s.id, rol)?.data.texto ?? ""))
              await notas.write(noteOf(s.id, rol) ?? null, { instructionId: s.id, rol, texto: s.note ?? "" }).catch(() => toast("El medicamento se guardó, pero no la nota. Reintentá."))
          }}
        />
      )}
      <div id="med-lista">
        {state.loading && !state.records && <div style={css("text-align:center;padding:20px;color:var(--muted2);font-size:0.9375rem")}>Cargando…</div>}
        {state.error && (
          <div className="abar a-rose" role="alert">
            <div className="as">
              {state.error}{" "}
              <button type="button" onClick={() => void state.reload()} style={css("background:none;border:none;color:var(--rose-t);text-decoration:underline;cursor:pointer")}>
                reintentar
              </button>
            </div>
          </div>
        )}
        {state.records && list.length === 0 && (
          <div style={css("text-align:center;padding:20px;color:var(--muted2);font-size:0.9375rem")} id="med-empty">
            No hay medicamentos cargados todavía · usá + agregar
          </div>
        )}
        {list.map((r) =>
          editor?.record?.id === r.id ? null : <MedicationCard key={r.id} record={r} patient={patient} state={state} notas={notas} enabled={enabled} onDenied={onDenied} onEdit={setEditor} />,
        )}
      </div>
      <a className="btn b-out" href="#acc-integrantes" style={css("font-size:0.9375rem;margin-top:8px;display:block;text-align:center;text-decoration:none")}>
        📤 Compartir médicos y medicación con un familiar
      </a>
    </Acc>
  )
}

function IndicationCard({ record, habit, patient, state, follow, enabled, onDenied, onEdit }: { record: CareInstruction; habit: Habit | undefined; patient: CarePatientSummary; state: InstructionsState; follow: FollowState; enabled: boolean; onDenied: () => void; onEdit: (t: EditorTarget) => void }) {
  const c = record.current
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState(false)
  const text = c.professionalSource ? (c.content.receivedText ?? deliveryLabels[c.professionalSource.field]) : (c.content.receivedText ?? "")
  const hecho = Boolean(habit?.doneToday)
  async function mark() {
    if (busy || !enabled) return
    setBusy(true)
    try {
      if (!habit) {
        // Primera vez: se organiza como checklist diario y se registra hoy, como indCheckin.
        await follow.activateDaily(record)
        const fresh = (await follow.reload())?.find((h) => h.schedule.instructionId === record.id)
        if (fresh?.next) await follow.declare(fresh, fresh.next, "done")
        await follow.reload()
        toast("Registrado como hecho hoy")
        return
      }
      if (hecho) {
        setUndo(true)
        return
      }
      if (habit.next) {
        await follow.declare(habit, habit.next, "done")
        toast("Registrado como hecho hoy")
        await follow.reload()
      }
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function confirmUndo() {
    if (!habit) return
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
  return (
    <div className="card c-dark" style={css("margin-bottom:8px")}>
      <div style={css("display:flex;align-items:center;gap:10px")}>
        <div className="li-ico" style={css("background:var(--rose-l);flex-shrink:0")} aria-hidden="true">
          {indIcon(text)}
        </div>
        <div style={css("flex:1;min-width:0")}>
          <div className="care-literal" style={css("font-size:1rem;font-weight:500;color:var(--text);margin-bottom:2px;margin-top:0")}>
            {text}
          </div>
          <div style={css("font-size:0.75rem;color:var(--muted)")}>
            {c.content.professional || "Sin médico"}
            {c.content.indicationDate ? ` · desde ${shortDate(c.content.indicationDate)}` : ""}
            {habit && habit.streak > 1 ? ` · 🔥 ${habit.streak} días seguidos` : ""}
          </div>
        </div>
        {c.state === "active" && (
          <button
            type="button"
            disabled={busy || !enabled}
            onClick={() => void mark()}
            aria-pressed={hecho}
            style={css(
              `flex-shrink:0;background:${hecho ? "rgba(60,160,100,.2)" : "rgba(20,15,35,.06)"};border:1.5px solid ${hecho ? "rgba(60,160,100,.5)" : "rgba(20,15,35,.15)"};border-radius:8px;padding:6px 12px;font-size:0.9375rem;color:${hecho ? "var(--green-t)" : "var(--muted)"};cursor:pointer;transition:all .2s;font-family:inherit`,
            )}
          >
            {hecho ? "✓ hecho" : "marcar hoy"}
          </button>
        )}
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
      <div style={css("display:flex;gap:4px;align-items:center;margin-top:8px;padding-top:8px;border-top:1px solid rgba(20,15,35,.05)")}>
        <span style={css("font-size:0.6875rem;color:var(--muted2);margin-right:4px")}>últimos 7 días</span>
        {(habit?.week ?? Array.from({ length: 7 }, (_, i) => ({ day: String(i), done: false, today: i === 6 }))).map((d) => (
          <div
            key={d.day}
            title={d.day}
            aria-hidden="true"
            style={css(
              `width:10px;height:10px;border-radius:50%;background:${d.done ? "#3CA064" : "rgba(20,15,35,.08)"};border:${d.today ? "1.5px solid rgba(60,160,100,.6)" : "1px solid rgba(20,15,35,.12)"};cursor:default`,
            )}
          />
        ))}
        <span className="proto-sr">{habit ? `${habit.week.filter((d) => d.done).length} de los últimos 7 días registrados como hechos` : "Sin seguimiento diario"}</span>
        {c.state !== "archived" && (
          <button type="button" aria-label={`Sacar ${text}`} disabled={!enabled} onClick={() => onEdit({ kind: "general", record, action: "archive" })} style={css("margin-left:auto;background:none;border:none;color:var(--muted2);font-size:0.9375rem;cursor:pointer")}>
            ✕
          </button>
        )}
      </div>
      <DetailFold record={record} patient={patient} state={state} enabled={enabled} onDenied={onDenied} onCorrect={record.origin === "manual_family" ? () => onEdit({ kind: "general", record, action: "correct" }) : undefined} />
    </div>
  )
}

export function IndicationsAcc({
  patient,
  state,
  follow,
  enabled,
  onDenied,
  open,
  onToggle,
}: {
  patient: CarePatientSummary
  state: InstructionsState
  follow: FollowState
  enabled: boolean
  onDenied: () => void
  open: boolean
  onToggle: (value?: boolean) => void
}) {
  const [editor, setEditor] = useState<EditorTarget | null>(null)
  const [intake, setIntake] = useState(false)
  const toast = useToast()
  const list = (state.records ?? []).filter((r) => r.current.content.kind === "general" && r.current.state !== "archived")
  return (
    <Acc id="acc-indicaciones" label="indicaciones del familiar 📋" open={open} onToggle={() => onToggle()}>
      <div id="indicaciones-lista">
        {state.records && list.length === 0 && <div style={css("font-size:0.9375rem;color:var(--muted2);padding:12px 0")}>Sin indicaciones cargadas · usá ➕ para agregar</div>}
        {list.map((r) =>
          editor?.record?.id === r.id ? null : (
            <IndicationCard
              key={r.id}
              record={r}
              habit={follow.habits?.find((h) => h.schedule.instructionId === r.id)}
              patient={patient}
              state={state}
              follow={follow}
              enabled={enabled}
              onDenied={onDenied}
              onEdit={setEditor}
            />
          ),
        )}
      </div>
      {editor && (
        <InstructionEditor
          key={`${editor.record?.id ?? "new"}:${editor.action}`}
          target={editor}
          patient={patient}
          enabled={enabled}
          professionals={professionalsOf(state.records)}
          onDenied={onDenied}
          onCancel={() => setEditor(null)}
          onSaved={async (s: EditorSaved) => {
            setEditor(null)
            await state.reload()
            if (s.checklist) {
              const fresh = await state.readDetail(s.id).catch(() => null)
              if (fresh) {
                try {
                  await follow.activateDaily(fresh)
                  await follow.reload()
                  toast("Indicación guardada y agregada a hábitos")
                  return
                } catch (e) {
                  toast(`Indicación guardada. ${(e as Error).message}`)
                  return
                }
              }
            }
            toast(s.action === "create" ? "Indicación guardada" : s.action === "archive" ? "Indicación sacada" : "Cambio guardado")
          }}
        />
      )}
      {intake && <CareInstructionIntake patient={patient} enabled={enabled} onDenied={onDenied} onSaved={() => void state.reload()} onClose={() => setIntake(false)} />}
      {!editor && (
        <button type="button" className="btn b-out" disabled={!enabled} onClick={() => setEditor({ kind: "general", action: "create" })} style={css("font-size:0.9375rem;margin-bottom:4px")}>
          ➕ agregar indicación
        </button>
      )}
      {!intake && (
        <button type="button" className="btn b-out" disabled={!enabled} onClick={() => setIntake(true)} style={css("font-size:0.9375rem;margin-bottom:4px;border-color:rgba(83,74,183,.35);color:#6353BE")}>
          📧 pegar mail del médico → convertir en indicaciones
        </button>
      )}
    </Acc>
  )
}
