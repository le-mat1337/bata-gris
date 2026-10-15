"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { assistCopy, normalizedSpeech, spokenDate, spokenNumber, spokenDay, type AssistContext, type AssistReference, type AssistResult } from "@/lib/care/assistance"
import { useCareAssistance } from "./assistance-provider"
import { CareDictation } from "./care-dictation"
import { CareReader } from "./care-reader"
export type GuidedField = {
  id: string; label: string; value: string; set: (value: string) => void;
  type?: "text"|"date"|"number"|"time"|"choice";
  options?: { value: string; label: string }[];
  help?: string; max?: number; required?: boolean;
}
export function CareFieldGuide({ fields, form, draftId, revisionKey, disabled = false, zone = "America/Argentina/Tucuman", onEvidence }: { fields: GuidedField[]; form: AssistContext["form"]; draftId: string; revisionKey: string; disabled?: boolean; zone?: string; onEvidence?: (reference: AssistReference) => void }) {
  const assistance = useCareAssistance(), locale = assistance?.locale || "es-AR"
  const [selected, setSelected] = useState(""), [proposal, setProposal] = useState<{ value: string; reference: AssistReference | null; explanation: string } | null>(null), [error,setError] = useState("")
  const [revision,setRevision] = useState(0)
  const current = useRef("")
  useLayoutEffect(() => { current.current = `${revisionKey}:${selected}:${disabled}`; return () => { current.current = "closed" } }, [revisionKey,selected,disabled])
  const field = fields.find(f => f.id === selected) || fields[0], index = fields.indexOf(field)
  useEffect(() => {
    // A manual edit invalidates a pending field interpretation and its confirmation.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProposal(null); setRevision(v => v + 1)
  }, [revisionKey, selected])
  if (!field) return null
  function choose(id: string) { setSelected(id); setProposal(null); setError("") }
  async function interpret(result: AssistResult) {
    const token = current.current
    let value: string | null = result.text, explanation = "Reemplaza solamente este campo. Los demás se conservan."
    if (field.type === "number") value = spokenNumber(result.text)
    if (field.type === "time") {
      const match = normalizedSpeech(result.text).match(/^(.+?)(?: dos puntos |:)(.+)$/)
      const hours = match && spokenNumber(match[1]), minutes = match && spokenNumber(match[2])
      value = hours !== null && minutes !== null && Number.isInteger(Number(hours)) && Number.isInteger(Number(minutes)) && Number(hours) < 24 && Number(minutes) < 60 ? `${hours!.padStart(2,"0")}:${minutes!.padStart(2,"0")}` : null
    }
    if (field.type === "date") {
      try {
        const now = await assistance!.clock()
        value = spokenDate(result.text,now,zone)
        explanation = `Fecha concreta: ${value ? spokenDay(value,locale) : "No identificada"}. Referencia del servidor: ${now}. Zona: ${zone}. Se requiere confirmar esta fecha.`
      } catch { value = null }
    }
    if (field.options) value = field.options.find(o => normalizedSpeech(o.label) === normalizedSpeech(result.text) || normalizedSpeech(o.value) === normalizedSpeech(result.text))?.value ?? null
    if (current.current !== token || disabled) return
    if (value === null || (field.max && value.length > field.max)) {
      setError("No pudimos representar ese dato sin adivinar. Volvé a dictar este campo o elegí un control; no se cambió el borrador."); return
    }
    setError(""); setProposal({ value, reference: { operationId: result.operationId, item: null }, explanation })
  }
  async function relative(word: string) {
    const token = current.current
    try {
      const now = await assistance!.clock(), value = spokenDate(word,now,zone)
      if (current.current !== token || disabled) return
      if (!value) throw Error()
      setProposal({ value, reference: null, explanation: `${word}: ${spokenDay(value,locale)}. Referencia del servidor: ${now}. Zona explícita: ${zone}. Confirmá antes de aplicar.` })
      setError("")
    } catch { if (current.current === token) setError("No pudimos comprobar la fecha del servidor. No se aplicó ninguna fecha.") }
  }
  const display = field.options?.find(o => o.value === field.value)?.label || field.value || "No informado"
  return <details className="care-field-guide">
    <summary>Completar y revisar con voz</summary>
    <fieldset disabled={disabled}>
      <p className="care-note">{assistCopy("choose",locale)}</p>
      <label>Campo para revisar<select aria-label="Campo para revisar" value={field.id} onChange={e => choose(e.target.value)}>{fields.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <div className="care-audio-actions">
        <button type="button" className="care-small-button" disabled={index === 0} onClick={() => choose(fields[index-1].id)}>Campo anterior</button>
        <button type="button" className="care-small-button" disabled={index >= fields.length-1} onClick={() => choose(fields[index+1].id)}>Campo siguiente</button>
      </div>
      <p className="care-literal"><strong>{field.label}:</strong> {display}</p>
      <CareReader enabled={!disabled} label="Escuchar campo y opciones" sections={[{ title: field.label, lines: [display, field.help || "", ...(field.options ? ["Opciones: " + field.options.map(o => o.label).join(". ")] : []), assistCopy("correction",locale)] }]}/>
      {field.help && <p className="care-note">{field.help}</p>}
      {field.options && <div className="care-guide-options">{field.options.map(o => <button type="button" key={o.value} className="care-small-button" aria-pressed={o.value === field.value} onClick={() => { field.set(o.value); setProposal(null) }}>{o.label}</button>)}</div>}
      {field.type === "date" && <><p className="care-note">{assistCopy("date",locale)} Zona: {zone}</p><label>Elegir fecha para este campo<input type="date" value={field.value} onChange={e => field.set(e.target.value)}/></label><div className="care-audio-actions">{["hoy","ayer","anteayer"].map(day => <button type="button" className="care-small-button" key={day} onClick={() => void relative(day)}>{day}</button>)}</div></>}
      {!field.required && <button type="button" className="care-small-button" onClick={() => { field.set(""); setProposal(null) }}>{assistCopy("unknown",locale)}</button>}
      <CareDictation key={field.id} context={{ form, draftId, field: field.id, revision }} revisionKey={`${revisionKey}:${selected}:${disabled}`} onUse={result => void interpret(result)}/>
      {error && <p role="alert" className="care-alert">{error}</p>}
      {proposal && <div className="care-assist-review"><p><strong>Dato propuesto:</strong> {proposal.value || "No informado"}</p><p>{proposal.explanation}</p><CareReader label="Escuchar corrección propuesta" sections={[{ title: field.label, lines: [proposal.value, proposal.explanation, assistCopy("review",locale)] }]}/><button type="button" className="care-btn" onClick={() => { if (proposal.reference) onEvidence?.(proposal.reference); field.set(proposal.value); setProposal(null) }}>{assistCopy("apply",locale)}</button><button type="button" className="care-small-button" onClick={() => setProposal(null)}>Descartar propuesta</button></div>}
    </fieldset>
  </details>
}
