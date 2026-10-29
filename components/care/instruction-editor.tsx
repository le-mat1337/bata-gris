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
import { preparePhoto, PhotoPrepareError } from "@/lib/care/image-prepare"
import type { AssistReference } from "@/lib/care/assistance"
import { CareFieldGuide, type GuidedField } from "./field-guide"
import { CareReader, CareMessageAudio } from "./care-reader"
import { esNuevoMedico } from "@/lib/care/professional-match"
import { Check } from "lucide-react"
import { DateParts } from "./sections/ui"
import { lugarDe } from "@/lib/care/personal"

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
export type EditorSaved = { id: string; action: InstructionCommand["action"]; checklist: boolean; note: string | null; addDoctor: string | null }
type Props = {
  target: EditorTarget
  patient: CarePatientSummary
  enabled: boolean
  professionals?: string[]
  // CU-10: médicos de «Turnos y médicos» del círculo; si el declarado no está, se ofrece sumarlo.
  circleDoctors?: string[] | null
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
  circleDoctors = null,
  otherNote = null,
  onSaved,
  onCancel,
  onDenied,
}: Props) {
  const [checklist, setChecklist] = useState(false)
  const [addDoctor, setAddDoctor] = useState(true)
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
    const nuevo = circleDoctors !== null && editingContent && esNuevoMedico(content.professional ?? "", circleDoctors)
    return { id, action: target.action, checklist: target.action === "create" && target.kind === "general" && checklist, note: content.note, addDoctor: nuevo && addDoctor ? (content.professional ?? "").trim() : null }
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
  const ownNotePlaceholder = own
    ? "Lo que nota el familiar · ej: le cae mal con el estómago vacío..."
    : "Tu observación · ej: recordar darlo con el desayuno, tiene alergia al..."
  const fieldClass = "cuidado-field"
  const err = (fid: string) => ({ "aria-invalid": invalid === fid || undefined, "aria-describedby": invalid === fid ? `${id}-error` : undefined })
  return (
    <div
      ref={root}
      className="cuidado-card space-y-5 p-5"
      id={m ? "form-medicamento" : "form-indicacion"}
      role="region"
      aria-label={
        target.action === "create"
          ? `Nueva carga de ${target.kind === "medication" ? "medicación" : "indicación"} para ${patient.name}`
          : `${actionLabels[target.action]} · ${patient.name}`
      }
    >
      <h2 tabIndex={-1} ref={heading} className="text-[1.125rem] font-medium focus:outline-none">
        {phase === "uncertain"
          ? "Comprobar guardado"
          : conflict
            ? "Hay otra versión guardada"
            : review
              ? "Confirmá antes de guardar"
              : target.action === "create"
                ? m
                  ? "Paso 1 de 2 · Completar"
                  : "Paso 1 de 2 · Completar"
                : target.action === "correct"
                  ? `Corregir ${instructionTitle(content)}`
                  : `${target.action === "suspend" ? "Pausar" : target.action === "resume" ? "Reanudar" : "Sacar de la lista"}: ${instructionTitle(content)}`}
      </h2>
      <CareMessageAudio text={error} />
      {error && (
        <p role="alert" id={`${id}-error`} className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
          {error}
        </p>
      )}
      {conflict && (
        <div className="space-y-3">
          <p>
            Tu edición sigue acá. Versión guardada: {conflict.current.version}, de {conflict.current.reviewer.name}: {regimen(conflict.current.content)}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="cuidado-btn-outline"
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
                className="cuidado-btn"
                onClick={() => {
                  setVersion(conflict.current.version)
                  setConflict(null)
                  setReview(false)
                  setError("Conservaste tu edición. Tocá Revisar para verla sobre la versión más reciente.")
                }}
              >
                Conservar la mía
              </button>
            )}
          </div>
        </div>
      )}
      {phase === "uncertain" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => void reconcile()}>
            Comprobar resultado
          </button>
          {absent && (
            <button type="button" className="cuidado-btn-outline" disabled={!enabled} onClick={() => pending.current && void send(pending.current)}>
              Reintentar
            </button>
          )}
        </div>
      )}
      {!conflict && phase !== "uncertain" && review && (
        <div className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
          <p className="font-medium">
            {target.kind === "medication" || !editingContent ? `${instructionTitle(content)}` : (content.receivedText ?? "")}
          </p>
          <p>{editingContent ? regimen(content) : `${actionLabels[target.action]}: ${reason}`}</p>
          <p className="text-[0.9375rem] text-care-muted">
            {content.professional ? `Indicó ${content.professional} · para` : "Para"} {patient.name}. Es lo que cargaste vos: queda como carga familiar revisada, no como una confirmación médica.
          </p>
          {circleDoctors !== null && editingContent && esNuevoMedico(content.professional ?? "", circleDoctors) && (
            <label className="flex items-start gap-3 rounded-xl bg-care-surface p-3 text-[0.9375rem]">
              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-care-purple" checked={addDoctor} disabled={locked} onChange={(e) => setAddDoctor(e.target.checked)} />
              <span>
                Guardar también a <span className="font-medium [overflow-wrap:anywhere]">{(content.professional ?? "").trim()}</span> en «Turnos y médicos», para tener sus datos a mano.
              </span>
            </label>
          )}
        </div>
      )}
      {!conflict && phase !== "uncertain" && (
        <fieldset disabled={locked || review} className={`min-w-0 space-y-5 ${review ? "hidden" : ""}`}>
          {editingContent && m && (
            <>
              <div>
                <label className="cuidado-label" htmlFor="med-nombre">
                  Nombre del medicamento
                </label>
                <input ref={first} className={fieldClass} id="med-nombre" {...err("med-nombre")} placeholder="ej: Enalapril 10 mg" maxLength={200} value={m.name} onChange={(e) => med("name", e.target.value)} />
              </div>
              <div>
                <label className="cuidado-label" htmlFor="med-dosis">
                  Dosis
                </label>
                <input className={fieldClass} id="med-dosis" aria-describedby="med-dosis-ayuda" placeholder="ej: 1 comprimido, 5 ml" maxLength={200} value={m.dose ?? ""} onChange={(e) => med("dose", e.target.value)} />
                <p id="med-dosis-ayuda" className="cuidado-hint mt-1.5">
                  Como figura en la receta. Si no se sabe, queda «No informada».
                </p>
              </div>
              <div role="group" aria-labelledby="med-frec-label" aria-describedby="med-frec-ayuda" id="med-frec-opts">
                <p className="cuidado-label" id="med-frec-label">
                  Frecuencia
                </p>
                <p id="med-frec-ayuda" className="cuidado-hint mb-2">
                  «2 veces por día» no es lo mismo que «cada 12 horas»: elegí lo que dice la indicación.
                </p>
                <div className="flex flex-wrap gap-2">
                  {frequencyChips.map(([key, label]) => {
                    const on = m.frequency === key
                    return (
                      <button
                        type="button"
                        key={key}
                        className={`med-frec-btn cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}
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
                      >
                        {on && <Check className="h-4 w-4" aria-hidden="true" />}
                        {label}
                      </button>
                    )
                  })}
                </div>
                {m.frequency === "custom" && (
                  <div className="mt-3">
                    <label className="cuidado-label" htmlFor="med-frec-custom">
                      Otra frecuencia
                    </label>
                    <input className={fieldClass} id="med-frec-custom" {...err("med-frec-custom")} placeholder="ej: cada 6 horas, lunes y viernes" maxLength={500} value={m.customFrequency ?? ""} onChange={(e) => med("customFrequency", e.target.value)} />
                  </div>
                )}
              </div>
              <div>
                <label className="cuidado-label" htmlFor="med-momento">
                  Momento del día (opcional)
                </label>
                <select className={fieldClass} id="med-momento" value={m.moment ?? ""} onChange={(e) => med("moment", e.target.value)}>
                  <option value="">Sin momento indicado</option>
                  {MOMENTS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                  {m.moment && !MOMENTS.some(([v]) => v === m.moment) && <option value={m.moment}>{m.moment}</option>}
                </select>
              </div>
              <div className="space-y-3">
                <DateParts key={`desde-${version}`} id="med-desde" legend="Desde" value={m.startDate} onChange={(v) => dates("startDate", v)} invalid={invalid === "med-desde"} describedBy={invalid === "med-desde" ? `${id}-error` : undefined} />
                <div>
                  <label className="cuidado-label" htmlFor="med-ndias">
                    Cantidad de días (opcional)
                  </label>
                  <input className={`${fieldClass} num`} style={{ maxWidth: "10rem" }} id="med-ndias" {...err("med-ndias")} type="number" min="1" max="36500" placeholder="ej: 10" value={m.durationDays ?? ""} onChange={(e) => dates("durationDays", e.target.value)} />
                </div>
                <DateParts key={`hasta-${version}`} id="med-hasta" legend="O la fecha de fin (opcional)" value={m.endDate} onChange={(v) => dates("endDate", v)} invalid={invalid === "med-hasta"} describedBy={invalid === "med-hasta" ? `${id}-error` : undefined} />
                <p id="med-duracion-display" className="min-h-5 text-[0.9375rem] text-care-green-ink">
                  {m.startDate && m.endDate && m.durationDays && m.endDate >= m.startDate
                    ? `${m.durationDays} día${m.durationDays === 1 ? "" : "s"} · del ${longDate(m.startDate)} al ${longDate(m.endDate)}`
                    : ""}
                </p>
              </div>
              <ProfessionalPicker label="Médico que lo indicó" value={content.professional} options={professionals} onChange={(v) => field("professional", v)} placeholder="No sé o no se indicó" other="Otro (escribir)" inputPlaceholder="Nombre del médico" id="med-medico" />
              {!own && (
                <div>
                  <label className="cuidado-label" htmlFor="med-nota-otro">
                    Nota de la persona cuidada
                  </label>
                  <textarea className={fieldClass} id="med-nota-otro" rows={2} readOnly value={otherNote ?? ""} placeholder="La escribe desde su cuenta" />
                </div>
              )}
              <div>
                <label className="cuidado-label" htmlFor="med-nota">
                  {own ? "Tu nota sobre este medicamento (opcional)" : "Tu nota como cuidadora (opcional)"}
                </label>
                <textarea className={fieldClass} id="med-nota" rows={2} maxLength={2000} placeholder={ownNotePlaceholder} value={content.note ?? ""} onChange={(e) => field("note", e.target.value)} />
              </div>
              {own && (
                <div>
                  <label className="cuidado-label" htmlFor="med-nota-otro">
                    Nota de quien cuida
                  </label>
                  <textarea className={fieldClass} id="med-nota-otro" rows={2} readOnly value={otherNote ?? ""} placeholder="La escribe quien te cuida desde su cuenta" />
                </div>
              )}
            </>
          )}
          {editingContent && !m && (
            <>
              <div>
                <label className="cuidado-label" htmlFor="fi-texto">
                  Indicación
                </label>
                <input ref={first} className={fieldClass} id="fi-texto" {...err("fi-texto")} placeholder="ej: Dieta sin sal, reposo, ejercicio" maxLength={8000} value={content.receivedText ?? ""} onChange={(e) => field("receivedText", e.target.value)} />
              </div>
              <ProfessionalPicker label="Médico que la indicó" value={content.professional} options={professionals} onChange={(v) => field("professional", v)} placeholder="No sé o no se indicó" other="Otro (escribir)" inputPlaceholder="Médico que la indicó" id="fi-medico" />
              <DateParts key={`fi-${version}`} id="fi-fecha" legend="Fecha de la indicación (opcional)" value={content.indicationDate} onChange={(v) => field("indicationDate", v)} invalid={invalid === "fi-fecha"} describedBy={invalid === "fi-fecha" ? `${id}-error` : undefined} />
              {target.action === "create" && (
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4">
                  <input type="checkbox" id="fi-checklist" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={checklist} onChange={(e) => setChecklist(e.target.checked)} />
                  <span>
                    <span className="block font-medium">Organizar como checklist diario</span>
                    <span className="block text-[0.9375rem] text-care-muted">Después de guardar confirmás la zona y las próximas ocasiones.</span>
                  </span>
                </label>
              )}
            </>
          )}
          {editingContent && (
            <div>
              <label className="cuidado-label" htmlFor="fi-archivo">
                Foto o PDF de la receta o el estudio (opcional)
              </label>
              <input className={`${fieldClass} text-[0.9375rem]`} id="fi-archivo" type="file" accept={attachmentTypes.join(",")} onChange={(e) => void chooseAttachment(e.target, e.target.files?.[0] ?? null)} />
              {preparing && (
                <p role="status" className="mt-2 text-[0.9375rem] text-care-muted">
                  Preparando la foto en este dispositivo…
                </p>
              )}
              {(file || attachment) && (
                <p className="mt-2 flex items-center gap-2 text-[0.9375rem]">
                  {file?.name ?? attachment?.name}
                  <button
                    type="button"
                    className="cuidado-btn-ghost h-11 px-3"
                    onClick={() => {
                      setFile(null)
                      setAttachment(null)
                      const input = document.getElementById("fi-archivo") as HTMLInputElement | null
                      if (input) input.value = ""
                    }}
                  >
                    Quitar adjunto
                  </button>
                </p>
              )}
            </div>
          )}
          {editingContent && (
            <details className="proto-more">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">Más datos (opcional)</summary>
              <div className="mt-3 space-y-4">
                {m && (
                  <div>
                    <label className="cuidado-label" htmlFor={`${id}-unidad`}>
                      Unidad
                    </label>
                    <input className={fieldClass} id={`${id}-unidad`} placeholder="ej: mg, ml" maxLength={100} value={m.unit ?? ""} onChange={(e) => med("unit", e.target.value)} />
                  </div>
                )}
                {m && (
                  <div>
                    <label className="cuidado-label" htmlFor={`${id}-texto`}>
                      Texto recibido, tal como te lo indicaron
                    </label>
                    <textarea className={fieldClass} id={`${id}-texto`} rows={2} maxLength={8000} value={content.receivedText ?? ""} onChange={(e) => field("receivedText", e.target.value)} />
                  </div>
                )}
                <div>
                  <label className="cuidado-label" htmlFor={`${id}-fuente`}>
                    De dónde sale
                  </label>
                  <input className={fieldClass} id={`${id}-fuente`} placeholder="ej: receta, mensaje del médico" maxLength={500} value={content.source ?? ""} onChange={(e) => field("source", e.target.value)} />
                </div>
                {m && <DateParts key={`ind-${version}`} id={`${id}-fecha`} legend="Fecha de la indicación" value={content.indicationDate} onChange={(v) => field("indicationDate", v)} />}
                <CareReader label="Escuchar paciente y acción" sections={[{ title: "Carga", lines: [`Para ${patient.name}. Hospital: ${lugarDe(patient)}.`, actionLabels[target.action], "Guardar comparte esta carga con integrantes autorizados del círculo."] }]} enabled={enabled} />
                <CareFieldGuide form="instruction" draftId={id} fields={fields} revisionKey={JSON.stringify({ content, reason, version })} disabled={locked} onEvidence={(r) => setEvidence((v) => [...v.filter((x) => x.operationId !== r.operationId), r])} />
              </div>
            </details>
          )}
          {!editingContent && (
            <div className="space-y-3">
              <p className="text-care-muted">{regimen(content)}</p>
              <div>
                <label className="cuidado-label" htmlFor="care-change-reason">
                  {target.action === "archive" ? "¿Por qué lo sacás?" : "¿Qué te indicaron?"}
                </label>
                <textarea
                  ref={firstText}
                  className={fieldClass}
                  id="care-change-reason"
                  rows={2}
                  maxLength={1000}
                  placeholder={target.action === "archive" ? "ej: terminó el tratamiento" : "ej: lo indicó la doctora en la consulta"}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </div>
          )}
        </fieldset>
      )}
      {!conflict && phase !== "uncertain" && (
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {review ? (
            <>
              <button type="button" className="cuidado-btn-outline" disabled={locked} onClick={() => setReview(false)}>
                Volver a editar
              </button>
              <button type="button" className="cuidado-btn flex-1" disabled={locked} onClick={confirm}>
                {phase === "saving" ? "Guardando…" : "Confirmar y guardar"}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="cuidado-btn-outline" disabled={locked} onClick={onCancel}>
                Cancelar
              </button>
              <button type="button" className="cuidado-btn flex-1" disabled={locked || preparing} onClick={startReview}>
                {editingContent ? "Revisar" : "Revisar el cambio"}
              </button>
            </>
          )}
        </div>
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
const frequencyChips = [
  ["once_daily", "1 vez por día"],
  ["twice_daily", "2 veces por día"],
  ["three_daily", "3 veces por día"],
  ["every_8h", "Cada 8 horas"],
  ["every_12h", "Cada 12 horas"],
  ["custom", "Otra"],
] as const
export const MOMENTS = [
  ["mañana", "Mañana"],
  ["mediodía", "Mediodía"],
  ["tarde", "Tarde"],
  ["noche", "Noche"],
  ["con comida", "Con las comidas"],
  ["en ayunas", "En ayunas"],
] as const
const longDate = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })

// «Médico que lo indicó»: médicos ya cargados + «Otro (escribir)».
function ProfessionalPicker({
  label,
  value,
  options,
  onChange,
  placeholder,
  other,
  inputPlaceholder,
  id,
}: {
  label: string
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
      <label className="cuidado-label" htmlFor={`${id}-sel`}>
        {label}
      </label>
      <select
        className="cuidado-field"
        id={`${id}-sel`}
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
        <div className="mt-3">
          <label className="cuidado-label" htmlFor={id}>
            {inputPlaceholder}
          </label>
          <input className="cuidado-field" id={id} maxLength={200} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
        </div>
      )}
    </div>
  )
}
