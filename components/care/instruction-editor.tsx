"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  attachmentTypes,
  commandProblem,
  daysBetween,
  emptyContent,
  endFromDays,
  frequencies,
  instructionCommandSchema,
  instructionDetailSchema,
  instructionReceiptSchema,
  MAX_ATTACHMENT_BYTES,
  regimen,
  validDate,
  type CareInstruction,
  type InstructionCommand,
  type InstructionContent,
  type InstructionDetail,
} from "@/lib/care/instructions"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { actionLabels, instructionTitle } from "./instruction-summary"
import { css } from "./proto/css"
import { preparePhoto, PhotoPrepareError } from "@/lib/care/image-prepare"
import type { AssistReference } from "@/lib/care/assistance"
import { CareFieldGuide, type GuidedField } from "./field-guide"
import { CareReader, CareMessageAudio } from "./care-reader"

export type EditorTarget = {
  kind: InstructionContent["kind"]
  record?: CareInstruction
  action: InstructionCommand["action"]
  id?: string
  initial?: InstructionContent
  evidence?: AssistReference[]
  backup?: File
}
type Pending = { command: InstructionCommand; file: File | null; evidence: AssistReference[] }
export type EditorSaved = { id: string; action: InstructionCommand["action"]; checklist: boolean; note: string | null }
type Props = {
  target: EditorTarget
  patient: CarePatientSummary
  enabled: boolean
  professionals?: string[]
  // Nota del otro rol (🩷 familiar / 🤍 cuidadora), visible pero escrita desde la otra cuenta.
  otherNote?: string | null
  onSaved: (saved: EditorSaved) => void
  onCancel: () => void
  onDenied: () => void
}
export function InstructionEditor({
  target,
  patient,
  enabled,
  professionals = [],
  otherNote = null,
  onSaved,
  onCancel,
  onDenied,
}: Props) {
  const [checklist, setChecklist] = useState(false)
  const [content, setContent] = useState<InstructionContent>(
    () => target.initial ?? target.record?.current.content ?? emptyContent(target.kind),
  )
  const [version, setVersion] = useState(target.record?.current.version ?? 0)
  const [attachment, setAttachment] = useState(target.record?.current.attachment ?? null)
  const [file, setFile] = useState<File | null>(target.backup ?? null),
    [reason, setReason] = useState("")
  const [review, setReview] = useState(false)
  const [phase, setPhase] = useState<"editing" | "saving" | "uncertain">("editing")
  const [error, setError] = useState(""),
    [conflict, setConflict] = useState<InstructionDetail | null>(null)
  const [absent, setAbsent] = useState(false)
  const [invalid, setInvalid] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const attachRun = useRef(0)
  const root = useRef<HTMLDivElement>(null)
  const pending = useRef<Pending | null>(null),
    running = useRef(false),
    alive = useRef(true),
    allowed = useRef(enabled)
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  const heading = useRef<HTMLHeadingElement>(null),
    first = useRef<HTMLInputElement>(null),
    firstText = useRef<HTMLTextAreaElement>(null)
  const [id] = useState(() => target.id ?? target.record?.id ?? crypto.randomUUID())
  const [evidence, setEvidence] = useState<AssistReference[]>(target.evidence ?? [])
  const base = `/api/care/circles/${patient.circleId}/instructions`
  const editingContent = target.action === "create" || target.action === "correct"
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (review || conflict || phase === "uncertain") heading.current?.focus()
    else if (phase === "editing") (first.current ?? firstText.current)?.focus()
  }, [review, conflict, phase])
  // Camera photos usually exceed 3 MB: scale, orient and re-encode them on the device (drops EXIF/GPS).
  async function chooseAttachment(input: HTMLInputElement, selected: File | null) {
    const run = ++attachRun.current
    setFile(null)
    setError("")
    if (!selected) return
    const reject = (message: string) => {
      setError(message)
      input.value = ""
    }
    if (!attachmentTypes.includes(selected.type as (typeof attachmentTypes)[number])) return reject("Usá una foto JPEG/PNG o PDF de hasta 3 MB.")
    if (selected.type === "application/pdf") {
      if (selected.size > MAX_ATTACHMENT_BYTES) return reject("Usá una foto JPEG/PNG o PDF de hasta 3 MB.")
      setFile(selected)
      return
    }
    setPreparing(true)
    try {
      const prepared = await preparePhoto(selected)
      if (alive.current && run === attachRun.current) setFile(prepared)
    } catch (e) {
      if (alive.current && run === attachRun.current) reject(e instanceof PhotoPrepareError ? e.message : "No pudimos preparar la foto. Probá con otra.")
    } finally {
      if (alive.current && run === attachRun.current) setPreparing(false)
    }
  }
  function field(key: keyof InstructionContent, value: string) {
    setInvalid(null)
    setContent((c) => ({ ...c, [key]: value === "" ? null : value }))
  }
  function med(key: string, value: unknown) {
    setInvalid(null)
    setContent((c) => ({
      ...c,
      medication: c.medication
        ? {
            ...c.medication,
            [key]: value === "" && key !== "name" ? null : value,
          }
        : null,
    }))
  }
  function dates(key: "startDate" | "endDate" | "durationDays", value: string) {
    setInvalid(null)
    setContent((c) => {
      const m = { ...c.medication! }
      if (key === "durationDays") {
        m.durationDays = value ? Number(value) : null
        m.durationBasis = value ? "days" : null
        if (!value) m.endDate = null
      } else {
        m[key] = value || null
        if (key === "endDate") {
          m.durationBasis = value ? "end" : null
          if (!value) m.durationDays = null
        }
      }
      if (m.startDate && validDate(m.startDate)) {
        if (
          m.durationBasis === "days" &&
          m.durationDays &&
          Number.isInteger(m.durationDays) &&
          m.durationDays > 0 &&
          m.durationDays <= 36500
        )
          m.endDate = endFromDays(m.startDate, m.durationDays)
        else if (m.durationBasis === "end" && m.endDate && validDate(m.endDate))
          m.durationDays = daysBetween(m.startDate, m.endDate)
      } else if (m.durationBasis === "end") m.durationDays = null
      // Removing an input also removes its calculated counterpart, never fabricates today.
      if (!m.startDate && m.durationBasis === "days") m.endDate = null
      return { ...c, medication: m }
    })
  }
  function makeCommand(): InstructionCommand {
    return {
      operationId: crypto.randomUUID(),
      instructionId: id,
      expectedVersion: version,
      action: target.action,
      reviewed: true,
      content: editingContent ? content : null,
      attachmentId: editingContent ? (file ? crypto.randomUUID() : (attachment?.id ?? null)) : null,
      reason: editingContent ? null : reason,
    }
  }
  function startReview() {
    const c = makeCommand(),
      parsed = instructionCommandSchema.safeParse(c)
    // The specific rule comes first: the schema alone only knows "out of limits" (HAL-04/05).
    const problem = commandProblem(c) ?? (!parsed.success ? "Revisá los campos y sus límites." : null)
    if (problem) {
      const fieldId = problemField(problem)
      setError(problem)
      setInvalid(fieldId)
      requestAnimationFrame(() => {
        const el = fieldId ? root.current?.querySelector<HTMLElement>(`#${fieldId}`) : null
        if (el) el.focus()
        else root.current?.querySelector<HTMLElement>("[role=alert]")?.scrollIntoView({ block: "nearest" })
      })
      return
    }
    setInvalid(null)
    setError("")
    setReview(true)
  }
  async function request(url: string, init?: RequestInit) {
    if (!allowed.current) throw Error("Acceso pendiente")
    const res = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    })
    if (!alive.current) throw Error("Contexto cerrado")
    if (res.status === 401 || res.status === 404) {
      onDenied()
      throw Error("Acceso no disponible")
    }
    return res
  }
  async function latest() {
    const res = await request(`${base}/${id}`)
    if (!res.ok) throw Error("No pudimos comprobar la versión guardada.")
    return instructionDetailSchema.parse(await res.json())
  }
  async function send(value: Pending) {
    if (running.current || !allowed.current) return
    running.current = true
    setPhase("saving")
    setError("")
    setAbsent(false)
    try {
      if (value.file) {
        const form = new FormData()
        form.set("file", value.file)
        form.set("instructionId", id)
        const res = await request(`${base}/attachments/${value.command.attachmentId}`, {
          method: "POST",
          body: form,
        })
        if (!res.ok) {
          if (res.status < 500) {
            const data = await res.json()
            setError(data.error)
            setPhase("editing")
            pending.current = null
            return
          }
          throw Error()
        }
      }
      const res = await request(value.evidence.length ? `/api/care/circles/${patient.circleId}/assistance` : base, {
        method: value.evidence.length ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value.evidence.length ? { target: "instruction", command: value.command, evidence: value.evidence } : value.command),
      })
      if (res.ok) {
        instructionReceiptSchema.parse(await res.json())
        if (alive.current) onSaved(saved())
        return
      }
      if (res.status === 409) {
        const data = await res.json()
        if (["version_conflict", "state_conflict", "archived"].includes(data.code)) {
          setConflict(await latest())
          setError(data.error)
        } else setError(data.error)
        pending.current = null
        setPhase("editing")
        return
      }
      if (res.status < 500) {
        const data = await res.json()
        setError(data.error)
        pending.current = null
        setPhase("editing")
        return
      }
      throw Error()
    } catch {
      if (alive.current) {
        setPhase("uncertain")
        setError(
          "No sabemos si se guardó. Conservamos esta carga en esta pestaña; comprobá el resultado antes de continuar. Si salís, consultá el listado antes de cargarlo otra vez.",
        )
      }
    } finally {
      running.current = false
    }
  }
  async function reconcile() {
    if (!pending.current || running.current || !allowed.current) return
    running.current = true
    setError("")
    try {
      const res = await request(`${base}/operations/${pending.current.command.operationId}`)
      if (!res.ok) throw Error()
      const data = await res.json()
      if (data.pending === true) {
        setAbsent(true)
        setError(
          "Todavía no hay un guardado confirmado para esta operación. Podés reintentar la misma carga.",
        )
      } else {
        instructionReceiptSchema.parse(data)
        onSaved(saved())
      }
    } catch {
      if (alive.current)
        setError("No pudimos comprobar el resultado. Reintentá cuando tengas conexión.")
    } finally {
      running.current = false
    }
  }
  function saved(): EditorSaved {
    return { id, action: target.action, checklist: target.action === "create" && target.kind === "general" && checklist, note: content.note }
  }
  function confirm() {
    if (!review || !enabled || running.current || pending.current) return
    pending.current = { command: makeCommand(), file, evidence }
    void send(pending.current)
  }
  const m = content.medication,
    locked = !enabled || phase !== "editing" || Boolean(conflict)
  const fields: GuidedField[] = editingContent ? [
    {id:"receivedText",label:"Texto recibido",value:content.receivedText || "",set:v=>field("receivedText",v),max:8000,required:!m},
    ...(m ? [
      {id:"name",label:"Nombre del medicamento",value:m.name,set:(v:string)=>med("name",v),max:200,required:true},
      {id:"dose",label:"Dosis o cantidad",value:m.dose || "",set:(v:string)=>med("dose",v),max:200},
      {id:"unit",label:"Unidad",value:m.unit || "",set:(v:string)=>med("unit",v),max:100},
      {id:"frequency",label:"Frecuencia recibida",value:m.frequency || "",set:(v:string)=>setContent(c=>({...c,medication:{...c.medication!,frequency:(v || null) as typeof m.frequency,customFrequency:v === "custom" ? c.medication!.customFrequency : null}})),options:[{value:"",label:"No informada"},...Object.entries(frequencies).map(([value,label])=>({value,label}))],help:"Dos veces al día no significa cada doce horas."},
      ...(m.frequency === "custom" ? [{id:"customFrequency",label:"Frecuencia personalizada literal",value:m.customFrequency || "",set:(v:string)=>med("customFrequency",v),max:500}] : []),
      {id:"moment",label:"Momento o condiciones",value:m.moment || "",set:(v:string)=>med("moment",v),max:500,help:"Mañana y noche no fija horas."},
      {id:"startDate",label:"Inicio recibido",value:m.startDate || "",set:(v:string)=>dates("startDate",v),type:"date" as const,help:"Si no sabés cuándo empezó, dejalo vacío. No es la fecha de carga."},
      {id:"durationDays",label:"Cantidad de días",value:String(m.durationDays ?? ""),set:(v:string)=>dates("durationDays",v),type:"number" as const},
      {id:"endDate",label:"Fin recibido",value:m.endDate || "",set:(v:string)=>dates("endDate",v),type:"date" as const},
      {id:"note",label:"Nota compartida",value:content.note || "",set:(v:string)=>field("note",v),max:2000},
    ] : []),
    {id:"source",label:"Fuente declarada",value:content.source || "",set:v=>field("source",v),max:500},
    {id:"professional",label:"Profesional declarado",value:content.professional || "",set:v=>field("professional",v),max:200},
    {id:"indicationDate",label:"Fecha de la indicación",value:content.indicationDate || "",set:v=>field("indicationDate",v),type:"date"},
  ] : [{id:"reason",label:"Motivo declarado del cambio",value:reason,set:setReason,max:1000,required:true}]
  // Notas del prototipo: 🩷 la del familiar (paciente) y 🤍 la de quien cuida. Cada cuenta escribe la propia.
  const own = patient.role === "patient"
  const ownNoteLabel = own ? "🩷 Nota del familiar sobre este medicamento" : "🤍 Tu nota como cuidadora"
  const ownNotePlaceholder = own
    ? "Lo que nota el familiar · ej: le cae mal con el estómago vacío..."
    : "Tu observación · ej: recordar darlo con el desayuno, tiene alergia al..."
  const ownNoteLabelStyle = own
    ? "display:block;font-size:0.8125rem;color:#C2457F;margin-bottom:4px"
    : "display:block;font-size:0.8125rem;color:rgba(20,15,35,.48);margin-bottom:4px"
  return (
    <div
      ref={root}
      className="card c-dark"
      id={m ? "form-medicamento" : "form-indicacion"}
      style={css("margin-bottom:10px")}
      aria-label={
        target.action === "create"
          ? `Nueva carga de ${target.kind === "medication" ? "medicación" : "indicación"} para ${patient.name}`
          : `${actionLabels[target.action]} · ${patient.name}`
      }
    >
      <h3 tabIndex={-1} ref={heading} style={css("font-size:0.9375rem;font-weight:500;color:rgba(20,15,35,.7);margin-bottom:10px")}>
        {phase === "uncertain"
          ? "Comprobar guardado"
          : conflict
            ? "Hay otra versión guardada"
            : target.action === "create"
              ? m
                ? "💊 Nuevo medicamento"
                : "Nueva indicación médica"
              : target.action === "correct"
                ? `✏️ Corregir ${instructionTitle(content)}`
                : `${target.action === "suspend" ? "⏸️ Pausar" : target.action === "resume" ? "▶️ Reanudar" : "🗑️ Sacar"} ${instructionTitle(content)}`}
      </h3>
      <CareMessageAudio text={error} />
      {error && (
        <div className="abar a-rose" role="alert" style={css("margin-bottom:10px")}>
          <div className="as" id={`${id}-error`}>{error}</div>
        </div>
      )}
      {conflict && (
        <div style={css("margin-bottom:10px")}>
          <p className="as" style={css("margin-bottom:8px")}>
            Tu edición sigue acá. Versión guardada: {conflict.current.version}, de {conflict.current.reviewer.name}: {regimen(conflict.current.content)}
          </p>
          <div style={css("display:flex;gap:8px")}>
            <button
              type="button"
              className="btn b-out"
              style={css("font-size:0.9375rem")}
              onClick={() => {
                if (conflict.current.state === "archived" || !editingContent) {
                  onCancel()
                  return
                }
                setContent(conflict.current.content)
                setAttachment(conflict.current.attachment)
                setFile(null)
                setVersion(conflict.current.version)
                setConflict(null)
                setReview(false)
                setError("")
              }}
            >
              Usar la guardada
            </button>
            {editingContent && conflict.current.state !== "archived" && (
              <button
                type="button"
                className="btn b-grad"
                style={css("font-size:0.9375rem")}
                onClick={() => {
                  setVersion(conflict.current.version)
                  setConflict(null)
                  setReview(false)
                  setError("Conservaste tu edición. Tocá Guardar para revisarla sobre la versión más reciente.")
                }}
              >
                Conservar la mía
              </button>
            )}
          </div>
        </div>
      )}
      {phase === "uncertain" && (
        <div style={css("display:flex;gap:8px;margin-bottom:10px")}>
          <button type="button" className="btn b-grad" style={css("font-size:0.9375rem")} disabled={!enabled} onClick={() => void reconcile()}>
            Comprobar resultado
          </button>
          {absent && (
            <button type="button" className="btn b-out" style={css("font-size:0.9375rem")} disabled={!enabled} onClick={() => pending.current && void send(pending.current)}>
              Reintentar
            </button>
          )}
        </div>
      )}
      {!conflict && phase !== "uncertain" && (
        <fieldset disabled={locked || review} style={css("border:none;padding:0;margin:0;min-width:0")}>
          {editingContent && m && (
            <>
              <input
                ref={first}
                className="inp"
                id="med-nombre"
                aria-invalid={invalid === "med-nombre" || undefined}
                aria-describedby={invalid === "med-nombre" ? `${id}-error` : undefined}
                aria-label="Nombre del medicamento"
                placeholder="Nombre · ej: Enalapril 10mg"
                maxLength={200}
                value={m.name}
                onChange={(e) => med("name", e.target.value)}
                style={css("margin-bottom:8px")}
              />
              <div style={css("display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px")}>
                <input
                  className="inp"
                  id="med-dosis"
                  aria-label="Dosis"
                  placeholder="Dosis · ej: 1 comprimido, 5ml"
                  maxLength={200}
                  value={m.dose ?? ""}
                  onChange={(e) => med("dose", e.target.value)}
                  style={css("color:var(--muted)")}
                />
                <ProfessionalPicker value={content.professional} options={professionals} onChange={(v) => field("professional", v)} placeholder="Médico que lo indicó..." other="➕ otro / escribir" inputPlaceholder="Nombre del médico" id="med-medico" />
              </div>
              <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:6px")} id="med-frec-label">
                Frecuencia
              </div>
              <div style={css("display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px")} id="med-frec-opts" role="group" aria-labelledby="med-frec-label">
                {frequencyChips.map(([key, label]) => {
                  const on = m.frequency === key
                  return (
                    <button
                      type="button"
                      key={key}
                      className="med-frec-btn"
                      aria-pressed={on}
                      onClick={() =>
                        setContent((c) => ({
                          ...c,
                          medication: {
                            ...c.medication!,
                            frequency: on ? null : key,
                            customFrequency: key === "custom" && !on ? c.medication!.customFrequency : null,
                          },
                        }))
                      }
                      style={css(on ? CHIP_ON : CHIP)}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
              {m.frequency === "custom" && (
                <input
                  className="inp"
                  id="med-frec-custom"
                aria-invalid={invalid === "med-frec-custom" || undefined}
                aria-describedby={invalid === "med-frec-custom" ? `${id}-error` : undefined}
                  aria-label="Frecuencia personalizada"
                  placeholder="Personalizar · ej: cada 6 horas, lunes y viernes..."
                  maxLength={500}
                  value={m.customFrequency ?? ""}
                  onChange={(e) => med("customFrequency", e.target.value)}
                  style={css("margin-bottom:8px")}
                />
              )}
              <select
                className="inp"
                id="med-momento"
                aria-label="Momento del día"
                value={m.moment ?? ""}
                onChange={(e) => med("moment", e.target.value)}
                style={css("color:var(--muted);margin-bottom:8px")}
              >
                <option value="">Momento del día (opcional)</option>
                {MOMENTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                {m.moment && !MOMENTS.some(([v]) => v === m.moment) && <option value={m.moment}>{m.moment}</option>}
              </select>
              <div style={css("margin-bottom:10px")}>
                <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:6px")}>Duración del tratamiento</div>
                <div style={css("display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px")}>
                  <div>
                    <label htmlFor="med-desde" style={css("font-size:0.75rem;color:var(--muted)")}>
                      Desde
                    </label>
                    <input className="inp" id="med-desde" aria-invalid={invalid === "med-desde" || undefined} aria-describedby={invalid === "med-desde" ? `${id}-error` : undefined} type="date" min="1900-01-01" max="2199-12-31" value={m.startDate ?? ""} onChange={(e) => dates("startDate", e.target.value)} style={css("color:var(--muted)")} />
                  </div>
                  <div>
                    <label htmlFor="med-ndias" style={css("font-size:0.75rem;color:var(--muted)")}>
                      Cantidad de días
                    </label>
                    <input className="inp" id="med-ndias" aria-invalid={invalid === "med-ndias" || undefined} aria-describedby={invalid === "med-ndias" ? `${id}-error` : undefined} type="number" min="1" max="36500" placeholder="ej: 10" value={m.durationDays ?? ""} onChange={(e) => dates("durationDays", e.target.value)} style={css("color:var(--muted)")} />
                  </div>
                </div>
                <div style={css("display:flex;align-items:center;gap:8px;margin-bottom:6px")}>
                  <div style={css("flex:1;height:1px;background:rgba(20,15,35,.06)")} />
                  <div style={css("font-size:0.75rem;color:var(--muted2)")}>o elegí fecha de fin</div>
                  <div style={css("flex:1;height:1px;background:rgba(20,15,35,.06)")} />
                </div>
                <input className="inp" id="med-hasta" aria-invalid={invalid === "med-hasta" || undefined} aria-describedby={invalid === "med-hasta" ? `${id}-error` : undefined} aria-label="Fecha de fin" type="date" min={m.startDate || "1900-01-01"} max="2199-12-31" value={m.endDate ?? ""} onChange={(e) => dates("endDate", e.target.value)} style={css("color:var(--muted);margin-bottom:4px")} />
                <div id="med-duracion-display" style={css("font-size:0.8125rem;color:var(--green-t);min-height:16px;margin-top:4px")}>
                  {m.startDate && m.endDate && m.durationDays && m.endDate >= m.startDate
                    ? `✓ ${m.durationDays} día${m.durationDays === 1 ? "" : "s"} · del ${longDate(m.startDate)} al ${longDate(m.endDate)}`
                    : ""}
                </div>
              </div>
              {!own && (
                <>
                  <label htmlFor="med-nota-otro" style={css("display:block;font-size:0.8125rem;color:#C2457F;margin-bottom:4px")}>
                    🩷 Nota del familiar sobre este medicamento
                  </label>
                  <textarea className="inp" id="med-nota-otro" rows={2} readOnly value={otherNote ?? ""} placeholder="La escribe tu familiar desde su cuenta" style={css("margin-bottom:8px;resize:none;line-height:1.5")} />
                </>
              )}
              <label htmlFor="med-nota" style={css(ownNoteLabelStyle)}>
                {ownNoteLabel}
              </label>
              <textarea
                className="inp"
                id="med-nota"
                rows={2}
                maxLength={2000}
                placeholder={ownNotePlaceholder}
                value={content.note ?? ""}
                onChange={(e) => field("note", e.target.value)}
                style={css("margin-bottom:12px;resize:none;line-height:1.5")}
              />
              {own && (
                <>
                  <label htmlFor="med-nota-otro" style={css("display:block;font-size:0.8125rem;color:rgba(20,15,35,.48);margin-bottom:4px")}>
                    🤍 Nota de quien cuida
                  </label>
                  <textarea className="inp" id="med-nota-otro" rows={2} readOnly value={otherNote ?? ""} placeholder="La escribe quien te cuida desde su cuenta" style={css("margin-bottom:12px;resize:none;line-height:1.5")} />
                </>
              )}
            </>
          )}
          {editingContent && !m && (
            <>
              <input
                ref={first}
                className="inp"
                id="fi-texto"
                aria-invalid={invalid === "fi-texto" || undefined}
                aria-describedby={invalid === "fi-texto" ? `${id}-error` : undefined}
                aria-label="Indicación"
                placeholder="Ej: Dieta sin sal, reposo, ejercicio..."
                maxLength={8000}
                value={content.receivedText ?? ""}
                onChange={(e) => field("receivedText", e.target.value)}
                style={css("margin-bottom:8px")}
              />
              <div style={css("margin-bottom:8px")}>
                <ProfessionalPicker value={content.professional} options={professionals} onChange={(v) => field("professional", v)} placeholder="Médico que la indicó..." other="➕ otro / escribir" inputPlaceholder="Médico que la indicó" id="fi-medico" />
              </div>
              <input className="inp" id="fi-fecha" aria-invalid={invalid === "fi-fecha" || undefined} aria-describedby={invalid === "fi-fecha" ? `${id}-error` : undefined} aria-label="Fecha de la indicación" type="date" min="1900-01-01" max="2199-12-31" value={content.indicationDate ?? ""} onChange={(e) => field("indicationDate", e.target.value)} style={css("margin-bottom:10px")} />
              {target.action === "create" && (
                <label style={css("display:flex;align-items:center;gap:8px;font-size:0.8125rem;color:var(--muted);margin-bottom:10px;cursor:pointer")}>
                  <input type="checkbox" id="fi-checklist" checked={checklist} onChange={(e) => setChecklist(e.target.checked)} style={css("width:15px;height:15px;accent-color:var(--rose)")} />
                  Organizar como checklist diario (después confirmás la zona y las ocasiones)
                </label>
              )}
            </>
          )}
          {editingContent && (
            <div style={css("margin-bottom:10px")}>
              <label htmlFor="fi-archivo" style={css("font-size:0.8125rem;color:var(--muted);display:block;margin-bottom:6px")}>
                Adjuntar foto o PDF (receta, estudio) · opcional
              </label>
              <input
                className="inp"
                id="fi-archivo"
                type="file"
                accept={attachmentTypes.join(",")}
                style={css("padding:8px;font-size:0.8125rem")}
                onChange={(e) => void chooseAttachment(e.target, e.target.files?.[0] ?? null)}
              />
              {preparing && (
                <div role="status" style={css("margin-top:8px;font-size:0.8125rem;color:var(--muted)")}>
                  Preparando la foto en este dispositivo…
                </div>
              )}
              {(file || attachment) && (
                <div style={css("margin-top:8px;font-size:0.8125rem;color:var(--muted)")}>
                  📎 {file?.name ?? attachment?.name}{" "}
                  <button
                    type="button"
                    style={css("background:none;border:none;color:var(--muted2);cursor:pointer;font-size:0.9375rem")}
                    aria-label="Quitar adjunto"
                    onClick={() => {
                      setFile(null)
                      setAttachment(null)
                      const input = document.getElementById("fi-archivo") as HTMLInputElement | null
                      if (input) input.value = ""
                    }}
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          )}
          {editingContent && (
            <details className="proto-more" style={css("margin-bottom:12px;font-size:0.8125rem;color:var(--muted)")}>
              <summary style={css("cursor:pointer;margin-bottom:6px")}>más datos (opcional)</summary>
              {m && (
                <input className="inp" aria-label="Unidad" placeholder="Unidad · ej: mg, ml" maxLength={100} value={m.unit ?? ""} onChange={(e) => med("unit", e.target.value)} style={css("margin-bottom:8px")} />
              )}
              {m && (
                <textarea className="inp" aria-label="Texto recibido" placeholder="Texto recibido · tal como te lo indicaron" rows={2} maxLength={8000} value={content.receivedText ?? ""} onChange={(e) => field("receivedText", e.target.value)} style={css("margin-bottom:8px;resize:none;line-height:1.5")} />
              )}
              <input className="inp" aria-label="Fuente" placeholder="Fuente · ej: receta, mensaje del médico" maxLength={500} value={content.source ?? ""} onChange={(e) => field("source", e.target.value)} style={css("margin-bottom:8px")} />
              {m && (
                <input className="inp" aria-label="Fecha de la indicación" type="date" min="1900-01-01" max="2199-12-31" value={content.indicationDate ?? ""} onChange={(e) => field("indicationDate", e.target.value)} style={css("margin-bottom:8px")} />
              )}
              <CareReader label="Escuchar paciente y acción" sections={[{ title: "Carga", lines: [`Para ${patient.name}. Hospital: ${patient.hospitalName}.`, actionLabels[target.action], "Guardar comparte esta carga con integrantes autorizados del círculo."] }]} enabled={enabled} />
              <CareFieldGuide form="instruction" draftId={id} fields={fields} revisionKey={JSON.stringify({ content, reason, version })} disabled={locked} onEvidence={(r) => setEvidence((v) => [...v.filter((x) => x.operationId !== r.operationId), r])} />
            </details>
          )}
          {!editingContent && (
            <>
              <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:8px")}>{regimen(content)}</div>
              <textarea
                ref={firstText}
                className="inp"
                id="care-change-reason"
                aria-label="Qué te indicaron"
                rows={2}
                maxLength={1000}
                placeholder={target.action === "archive" ? "¿Por qué lo sacás? · ej: terminó el tratamiento" : "¿Qué te indicaron? · ej: lo indicó la doctora en la consulta"}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                style={css("margin-bottom:12px;resize:none;line-height:1.5")}
              />
            </>
          )}
        </fieldset>
      )}
      {!conflict && phase !== "uncertain" && review && (
        <div className="abar a-blue" style={css("margin-bottom:10px")}>
          <div>
            <div className="at" style={css("color:var(--blue-t)")}>Confirmá antes de guardar</div>
            <div className="as">
              {target.kind === "medication" || !editingContent ? `${instructionTitle(content)} · ` : ""}
              {editingContent ? regimen(content) : `${actionLabels[target.action]}: ${reason}`}
              {content.professional ? ` · ${content.professional}` : ""} · para {patient.name}. Es lo que cargaste vos, no una validación médica.
            </div>
          </div>
        </div>
      )}
      {!conflict && phase !== "uncertain" && (
        <div style={css("display:flex;gap:8px")}>
          {review ? (
            <>
              <button type="button" className="btn b-grad" style={css("font-size:0.9375rem")} disabled={locked} onClick={confirm}>
                {phase === "saving" ? "Guardando…" : "Confirmar"}
              </button>
              <button type="button" className="btn b-out" style={css("font-size:0.9375rem")} disabled={locked} onClick={() => setReview(false)}>
                Corregir
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn b-grad" style={css("font-size:0.9375rem")} disabled={locked || preparing} onClick={startReview}>
                Guardar
              </button>
              <button type="button" className="btn b-out" style={css("font-size:0.9375rem")} disabled={locked} onClick={onCancel}>
                Cancelar
              </button>
            </>
          )}
        </div>
      )}
      {/* Visible next to the button too; the alert above already announces it. */}
      {error && !review && !conflict && phase === "editing" && (
        <p aria-hidden="true" style={css("font-size:0.8125rem;color:var(--rose-t);margin-top:8px")}>
          {error}
        </p>
      )}
    </div>
  )
}

// The field each validation message refers to, so it can be marked and focused.
function problemField(problem: string): string | null {
  if (problem === "Escribí el nombre del medicamento.") return "med-nombre"
  if (problem === "Revisá la frecuencia personalizada.") return "med-frec-custom"
  if (problem.startsWith("Revisá las fechas del tratamiento")) return "med-desde"
  if (problem === "El fin no puede ser anterior al inicio.") return "med-hasta"
  if (problem === "El inicio, los días y la fecha de fin no coinciden." || problem === "Revisá la cantidad de días del tratamiento." || problem === "Revisá cómo ingresaste la duración.") return "med-ndias"
  if (problem === "Escribí el texto recibido de la indicación.") return "fi-texto"
  if (problem.startsWith("Revisá la fecha de la indicación")) return "fi-fecha"
  return null
}
const CHIP =
  "padding:5px 10px;border-radius:6px;font-size:0.8125rem;font-family:inherit;cursor:pointer;background:rgba(20,15,35,.06);border:1px solid rgba(20,15,35,.12);color:var(--muted)"
// medFrecSel (9681): seleccionado rosa. #e87fb4 queda a 1,8:1; se usa el mismo tono a ≥3:1.
const CHIP_ON =
  "padding:5px 10px;border-radius:6px;font-size:0.8125rem;font-family:inherit;cursor:pointer;background:rgba(212,83,126,.18);border:1px solid rgba(212,83,126,.5);color:#C2457F"
const frequencyChips = [
  ["once_daily", "1 vez / día"],
  ["every_8h", "cada 8 hs"],
  ["every_12h", "cada 12 hs"],
  ["twice_daily", "2 veces / día"],
  ["three_daily", "3 veces / día"],
  ["custom", "personalizar"],
] as const
export const MOMENTS = [
  ["mañana", "🌅 Mañana"],
  ["mediodía", "🍽️ Mediodía"],
  ["tarde", "☀️ Tarde"],
  ["noche", "🌙 Noche"],
  ["con comida", "🥘 Con comida"],
  ["en ayunas", "💧 En ayunas"],
] as const
const longDate = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })

// Selector «Médico que lo indicó» del prototipo: médicos ya cargados + «otro / escribir».
function ProfessionalPicker({
  value,
  options,
  onChange,
  placeholder,
  other,
  inputPlaceholder,
  id,
}: {
  value: string | null
  options: string[]
  onChange: (value: string) => void
  placeholder: string
  other: string
  inputPlaceholder: string
  id: string
}) {
  const known = [...new Set(options.filter(Boolean))]
  const [writing, setWriting] = useState(Boolean(value && !known.includes(value)))
  return (
    <div>
      <select
        className="inp"
        id={`${id}-sel`}
        aria-label={placeholder.replace("...", "")}
        value={writing ? "__otro__" : (value ?? "")}
        onChange={(e) => {
          if (e.target.value === "__otro__") {
            setWriting(true)
            onChange("")
          } else {
            setWriting(false)
            onChange(e.target.value)
          }
        }}
        style={css("color:var(--muted)")}
      >
        <option value="">{placeholder}</option>
        {known.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
        <option value="__otro__">{other}</option>
      </select>
      {writing && (
        <input className="inp" id={id} aria-label={inputPlaceholder} placeholder={inputPlaceholder} maxLength={200} value={value ?? ""} onChange={(e) => onChange(e.target.value)} style={css("color:var(--muted);margin-top:6px")} />
      )}
    </div>
  )
}
