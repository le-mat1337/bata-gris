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
import { actionLabels, InstructionSummary } from "./instruction-summary"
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
type Props = {
  target: EditorTarget
  patient: CarePatientSummary
  enabled: boolean
  onSaved: () => void
  onCancel: () => void
  onDenied: () => void
}
export function InstructionEditor({
  target,
  patient,
  enabled,
  onSaved,
  onCancel,
  onDenied,
}: Props) {
  const [content, setContent] = useState<InstructionContent>(
    () => target.initial ?? target.record?.current.content ?? emptyContent(target.kind),
  )
  const [version, setVersion] = useState(target.record?.current.version ?? 0)
  const [attachment, setAttachment] = useState(target.record?.current.attachment ?? null)
  const [file, setFile] = useState<File | null>(target.backup ?? null),
    [reason, setReason] = useState("")
  const [review, setReview] = useState(false),
    [checked, setChecked] = useState(false)
  const [phase, setPhase] = useState<"editing" | "saving" | "uncertain">("editing")
  const [error, setError] = useState(""),
    [conflict, setConflict] = useState<InstructionDetail | null>(null)
  const [absent, setAbsent] = useState(false)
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
  function field(key: keyof InstructionContent, value: string) {
    setContent((c) => ({ ...c, [key]: value === "" ? null : value }))
  }
  function med(key: string, value: unknown) {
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
    const problem = !parsed.success ? "Revisá los campos y sus límites." : commandProblem(c)
    if (problem) {
      setError(problem)
      return
    }
    setError("")
    setChecked(false)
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
        if (alive.current) onSaved()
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
        onSaved()
      }
    } catch {
      if (alive.current)
        setError("No pudimos comprobar el resultado. Reintentá cuando tengas conexión.")
    } finally {
      running.current = false
    }
  }
  function confirm() {
    if (!checked || !enabled || running.current || pending.current) return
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
  return (
    <section
      className="care-card care-instruction-form"
      aria-label={
        target.action === "create"
          ? `Nueva carga de ${target.kind === "medication" ? "medicación" : "indicación"}`
          : actionLabels[target.action]
      }
    >
      <h3 tabIndex={-1} ref={heading}>
        {phase === "uncertain"
          ? "Comprobar guardado"
          : conflict
            ? "Hay otra versión guardada"
            : review
              ? "Revisá antes de guardar"
              : target.action === "create"
                ? m
                  ? "💊 Nuevo medicamento"
                  : "Nueva indicación general"
                : actionLabels[target.action]}
      </h3>
      <p className="care-note">
        Para <strong>{patient.name}</strong> · {patient.hospitalName}
      </p>
      <CareReader label="Escuchar paciente y acción" sections={[{title:"Revisión de la carga",lines:[`Para ${patient.name}. Hospital: ${patient.hospitalName}.`,actionLabels[target.action],"Revisar no guarda. Confirmar guardará esta revisión familiar y la compartirá con integrantes autorizados del círculo."]}]} enabled={enabled}/>
      {!review && !conflict && <CareFieldGuide form="instruction" draftId={id} fields={fields} revisionKey={JSON.stringify({content,reason,version})} disabled={locked} onEvidence={r=>setEvidence(v=>[...v.filter(x=>x.operationId!==r.operationId),r])}/>}
      <CareMessageAudio text={error}/>
      {error && (
        <p role="alert" className="care-alert">
          {error}
        </p>
      )}
      {conflict && (
        <div className="care-conflict">
          <p>
            Tu edición sigue en esta pestaña. Versión guardada: {conflict.current.version}, revisada
            por {conflict.current.reviewer.name}.
          </p>
          <InstructionSummary content={conflict.current.content} revision={conflict.current} />
          <div className="care-form-actions">
            <button
              className="care-btn care-btn-secondary"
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
                setChecked(false)
                setError("")
              }}
            >
              Cargar versión guardada
            </button>
            {editingContent && conflict.current.state !== "archived" && (
              <button
                className="care-btn"
                onClick={() => {
                  setVersion(conflict.current.version)
                  setConflict(null)
                  setReview(false)
                  setChecked(false)
                  setError(
                    "Conservaste tu edición. Revisala completa antes de confirmar sobre la versión más reciente.",
                  )
                }}
              >
                Conservar mi edición y revisar
              </button>
            )}
          </div>
        </div>
      )}
      {phase === "uncertain" && (
        <div className="care-form-actions">
          <button className="care-btn" disabled={!enabled} onClick={() => void reconcile()}>
            Comprobar resultado
          </button>
          {absent && (
            <button
              className="care-btn care-btn-secondary"
              disabled={!enabled}
              onClick={() => pending.current && void send(pending.current)}
            >
              Reintentar el mismo guardado
            </button>
          )}
        </div>
      )}
      {!conflict && (
        <>
          {review ? (
            <>
              <InstructionSummary content={content} />
              {!editingContent && (
                <p className="care-literal">
                  <strong>{actionLabels[target.action]}:</strong> {reason}
                </p>
              )}
              <p className="care-note">
                Respaldo: {file?.name ?? attachment?.name ?? "Sin adjunto"}
                {attachment && !file && " · Se conserva el archivo guardado"}
              </p>
              <p className="care-alert">
                Carga familiar{evidence.length ? " asistida" : " manual"}. Esta revisión confirma lo que incorporaste; no
                es una validación médica dentro de BataGris.
              </p>
              <label className="care-review-check">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={locked}
                  onChange={(e) => setChecked(e.target.checked)}
                />
                Revisé el paciente, la carga, su fuente y los datos que faltan.
              </label>
            </>
          ) : (
            <fieldset disabled={locked}>
              {editingContent ? (
                <>
                  {m && (
                    <>
                      <div className="care-field">
                        <label htmlFor="med-nombre">Nombre del medicamento *</label>
                        <input
                          ref={first}
                          id="med-nombre"
                          className="care-input"
                          maxLength={200}
                          value={m.name}
                          onChange={(e) => med("name", e.target.value)}
                          placeholder="Nombre tal como te lo indicaron"
                        />
                      </div>
                      <div className="care-form-grid">
                        <div className="care-field">
                          <label htmlFor="med-dosis">Dosis o cantidad</label>
                          <input
                            id="med-dosis"
                            className="care-input"
                            maxLength={200}
                            value={m.dose ?? ""}
                            onChange={(e) => med("dose", e.target.value)}
                            placeholder="Si la conocés"
                          />
                        </div>
                        <div className="care-field">
                          <label htmlFor="med-unidad">Unidad</label>
                          <input
                            id="med-unidad"
                            className="care-input"
                            maxLength={100}
                            value={m.unit ?? ""}
                            onChange={(e) => med("unit", e.target.value)}
                            placeholder="Si está informada"
                          />
                        </div>
                      </div>
                      <fieldset className="care-frequency">
                        <legend>Frecuencia</legend>
                        <div className="care-frequency-options">
                          {Object.entries(frequencies).map(([key, label]) => (
                            <button
                              type="button"
                              key={key}
                              aria-pressed={m.frequency === key}
                              onClick={() =>
                                setContent((c) => ({
                                  ...c,
                                  medication: {
                                    ...c.medication!,
                                    frequency: key as NonNullable<typeof m.frequency>,
                                    customFrequency:
                                      key === "custom" && c.medication!.frequency === "custom"
                                        ? c.medication!.customFrequency
                                        : null,
                                  },
                                }))
                              }
                            >
                              {label}
                            </button>
                          ))}
                          <button
                            type="button"
                            aria-pressed={m.frequency === null}
                            onClick={() =>
                              setContent((c) => ({
                                ...c,
                                medication: {
                                  ...c.medication!,
                                  frequency: null,
                                  customFrequency: null,
                                },
                              }))
                            }
                          >
                            No informada
                          </button>
                        </div>
                      </fieldset>
                      {m.frequency === "custom" && (
                        <div className="care-field">
                          <label htmlFor="med-frec-custom">Frecuencia personalizada</label>
                          <input
                            id="med-frec-custom"
                            className="care-input"
                            maxLength={500}
                            value={m.customFrequency ?? ""}
                            onChange={(e) => med("customFrequency", e.target.value)}
                            placeholder="Tal como te lo indicaron"
                          />
                        </div>
                      )}
                      <div className="care-field">
                        <label htmlFor="med-momento">Momento del día o condiciones</label>
                        <input
                          id="med-momento"
                          className="care-input"
                          list="care-moments"
                          maxLength={500}
                          value={m.moment ?? ""}
                          onChange={(e) => med("moment", e.target.value)}
                          placeholder="Opcional · podés escribir otra pauta"
                        />
                        <datalist id="care-moments">
                          {["Mañana", "Mediodía", "Tarde", "Noche", "Con comida", "En ayunas"].map(
                            (v) => (
                              <option key={v} value={v} />
                            ),
                          )}
                        </datalist>
                      </div>
                      <fieldset className="care-duration">
                        <legend>Duración del tratamiento</legend>
                        <div className="care-form-grid">
                          <div className="care-field">
                            <label htmlFor="med-desde">Desde</label>
                            <input
                              id="med-desde"
                              className="care-input"
                              type="date"
                              min="1900-01-01"
                              max="2199-12-31"
                              value={m.startDate ?? ""}
                              onChange={(e) => dates("startDate", e.target.value)}
                            />
                          </div>
                          <div className="care-field">
                            <label htmlFor="med-ndias">Cantidad de días</label>
                            <input
                              id="med-ndias"
                              className="care-input"
                              type="number"
                              min="1"
                              max="36500"
                              value={m.durationDays ?? ""}
                              onChange={(e) => dates("durationDays", e.target.value)}
                            />
                          </div>
                        </div>
                        <div className="care-field">
                          <label htmlFor="med-hasta">O elegí fecha de fin</label>
                          <input
                            id="med-hasta"
                            className="care-input"
                            type="date"
                            min={m.startDate || "1900-01-01"}
                            max="2199-12-31"
                            value={m.endDate ?? ""}
                            onChange={(e) => dates("endDate", e.target.value)}
                          />
                        </div>
                        {m.startDate && m.endDate && m.durationDays && (
                          <p className="care-note">
                            {m.durationDays} días · del {m.startDate.split("-").reverse().join("/")}{" "}
                            al {m.endDate.split("-").reverse().join("/")}. El inicio cuenta como día
                            1.
                          </p>
                        )}
                      </fieldset>
                    </>
                  )}
                  <div className="care-field">
                    <label htmlFor="fi-texto">Texto recibido {m ? "(si lo tenés)" : "*"}</label>
                    <textarea
                      ref={m ? undefined : firstText}
                      id="fi-texto"
                      className="care-input"
                      rows={3}
                      maxLength={8000}
                      value={content.receivedText ?? ""}
                      onChange={(e) => field("receivedText", e.target.value)}
                      placeholder="Transcribí o pegá lo que recibiste, sin completar los datos que faltan."
                    />
                  </div>
                  <div className="care-field">
                    <label htmlFor="fi-medico">Profesional declarado</label>
                    <input
                      id="fi-medico"
                      className="care-input"
                      maxLength={200}
                      value={content.professional ?? ""}
                      onChange={(e) => field("professional", e.target.value)}
                      placeholder="Nombre, si lo conocés"
                    />
                  </div>
                  <div className="care-field">
                    <label htmlFor="fi-fuente">Fuente de la indicación</label>
                    <input
                      id="fi-fuente"
                      className="care-input"
                      maxLength={500}
                      value={content.source ?? ""}
                      onChange={(e) => field("source", e.target.value)}
                      placeholder="Ej.: receta, mensaje o conversación"
                    />
                  </div>
                  <div className="care-field">
                    <label htmlFor="fi-fecha">Fecha conocida de la indicación</label>
                    <input
                      id="fi-fecha"
                      className="care-input"
                      type="date"
                      min="1900-01-01"
                      max="2199-12-31"
                      value={content.indicationDate ?? ""}
                      onChange={(e) => field("indicationDate", e.target.value)}
                    />
                  </div>
                  {m && (
                    <div className="care-field care-med-note">
                      <label htmlFor="med-nota">Tu nota compartida sobre este medicamento</label>
                      <textarea
                        id="med-nota"
                        className="care-input"
                        rows={2}
                        maxLength={2000}
                        value={content.note ?? ""}
                        onChange={(e) => field("note", e.target.value)}
                      />
                      <p className="care-note">
                        La ven los integrantes autorizados. Si la modificás, la nueva versión queda
                        a tu nombre; la anterior se conserva.
                      </p>
                    </div>
                  )}
                  <div className="care-field">
                    <label htmlFor="fi-archivo">
                      Respaldo opcional · JPEG, PNG o PDF · hasta 3 MB
                    </label>
                    <input
                      id="fi-archivo"
                      className="care-input care-file-input"
                      type="file"
                      accept={attachmentTypes.join(",")}
                      onChange={(e) => {
                        const selected = e.target.files?.[0] ?? null
                        if (
                          selected &&
                          (selected.size > MAX_ATTACHMENT_BYTES ||
                            !attachmentTypes.includes(
                              selected.type as (typeof attachmentTypes)[number],
                            ))
                        ) {
                          setError("Usá una foto JPEG/PNG o PDF de hasta 3 MB.")
                          e.target.value = ""
                          setFile(null)
                          return
                        }
                        setFile(selected)
                        setError("")
                      }}
                    />
                    {(file || attachment) && (
                      <>
                        <p className="care-note">
                          📎 {file?.name ?? attachment?.name}
                          {file ? " · Pendiente de guardar" : " · Respaldo actual"}
                        </p>
                        <button
                          type="button"
                          className="care-small-button"
                          onClick={() => {
                            setFile(null)
                            setAttachment(null)
                            const input = document.getElementById("fi-archivo") as HTMLInputElement
                            if (input) input.value = ""
                          }}
                        >
                          Quitar respaldo de esta versión
                        </button>
                      </>
                    )}
                    <p className="care-note">
                      Se conserva como fuente de la carga, sin interpretar su contenido. Si
                      reemplazás un respaldo guardado, el anterior permanece en la historia.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <p className="care-regimen">{regimen(content)}</p>
                  <p className="care-note">
                    Registrá el cambio que te informaron. Suspender o archivar detiene el
                    seguimiento desde la confirmación; los momentos sin hora conservan el día
                    actual. Reanudar requiere organizar de nuevo el inicio, sin extender el
                    tratamiento. BataGris no recomienda iniciar, suspender ni modificar
                    tratamientos.
                  </p>
                  <div className="care-field">
                    <label htmlFor="care-change-reason">Cambio informado *</label>
                    <textarea
                      ref={firstText}
                      id="care-change-reason"
                      className="care-input"
                      rows={3}
                      maxLength={1000}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </div>
                </>
              )}
            </fieldset>
          )}
          {phase !== "uncertain" && (
            <div className="care-form-actions">
              {review ? (
                <>
                  <button className="care-btn" disabled={locked || !checked} onClick={confirm}>
                    {phase === "saving" ? "Guardando…" : "Confirmar guardado"}
                  </button>
                  <button
                    className="care-btn care-btn-secondary"
                    disabled={locked}
                    onClick={() => {
                      setReview(false)
                      setChecked(false)
                    }}
                  >
                    Corregir carga
                  </button>
                </>
              ) : (
                <button className="care-btn" disabled={locked} onClick={startReview}>
                  Revisar carga
                </button>
              )}
              <button className="care-btn care-btn-secondary" disabled={locked} onClick={onCancel}>
                Cancelar
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
