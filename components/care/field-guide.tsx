"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { assistCopy, normalizedSpeech, relativeDay, spokenDate, spokenNumber, spokenDay, spokenTime, type AssistContext, type AssistReference, type AssistResult } from "@/lib/care/assistance"
import { useCareAssistance, useCareLocale } from "./assistance-provider"
import { CareDictation } from "./care-dictation"
import { CareReader } from "./care-reader"
export type GuidedField = {
  id: string; label: string; value: string; set: (value: string) => void;
  type?: "text"|"date"|"number"|"time"|"choice";
  options?: { value: string; label: string }[];
  help?: string; max?: number; required?: boolean;
}
// Días relativos de los botones: el rótulo sale del idioma de la pantalla y la fecha, del desplazamiento.
const RELATIVE = [["today", 0], ["yesterday", -1], ["dayBeforeYesterday", -2]] as const
export function CareFieldGuide({ fields, form, draftId, revisionKey, disabled = false, zone = "America/Argentina/Tucuman", onEvidence }: { fields: GuidedField[]; form: AssistContext["form"]; draftId: string; revisionKey: string; disabled?: boolean; zone?: string; onEvidence?: (reference: AssistReference) => void }) {
  const assistance = useCareAssistance(), locale = useCareLocale()
  const t = useTranslations("careAssist.guide"), ta = useTranslations("careAssist")
  const copy = (key: Parameters<typeof assistCopy>[0]) => assistCopy(key, locale, ta)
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
    let value: string | null = result.text, explanation = t("replaceOnly")
    if (field.type === "number") value = spokenNumber(result.text, locale)
    if (field.type === "time") value = spokenTime(result.text, locale)
    if (field.type === "date") {
      try {
        const now = await assistance!.clock()
        value = spokenDate(result.text,now,zone,locale)
        explanation = t("dateExplanation", { date: value ? spokenDay(value,locale) : t("notIdentified"), now, zone })
      } catch { value = null }
    }
    if (field.options) value = field.options.find(o => normalizedSpeech(o.label) === normalizedSpeech(result.text) || normalizedSpeech(o.value) === normalizedSpeech(result.text))?.value ?? null
    if (current.current !== token || disabled) return
    if (value === null || (field.max && value.length > field.max)) {
      setError(t("cantRepresent")); return
    }
    setError(""); setProposal({ value, reference: { operationId: result.operationId, item: null }, explanation })
  }
  async function relative(word: string, offset: number) {
    const token = current.current
    try {
      const now = await assistance!.clock(), value = relativeDay(now,zone,offset)
      if (current.current !== token || disabled) return
      if (!value) throw Error()
      setProposal({ value, reference: null, explanation: t("relativeExplanation", { word, date: spokenDay(value,locale), now, zone }) })
      setError("")
    } catch { if (current.current === token) setError(t("serverDateError")) }
  }
  const display = field.options?.find(o => o.value === field.value)?.label || field.value || t("notInformed")
  return <details className="care-field-guide">
    <summary>{t("summary")}</summary>
    <fieldset disabled={disabled}>
      <p className="care-note">{copy("choose")}</p>
      <label>{t("field")}<select aria-label={t("field")} value={field.id} onChange={e => choose(e.target.value)}>{fields.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <div className="care-audio-actions">
        <button type="button" className="care-small-button" disabled={index === 0} onClick={() => choose(fields[index-1].id)}>{t("previousField")}</button>
        <button type="button" className="care-small-button" disabled={index >= fields.length-1} onClick={() => choose(fields[index+1].id)}>{t("nextField")}</button>
      </div>
      <p className="care-literal"><strong>{field.label}:</strong> {display}</p>
      <CareReader enabled={!disabled} label={t("listenField")} sections={[{ title: field.label, lines: [display, field.help || "", ...(field.options ? [t("options", { options: field.options.map(o => o.label).join(". ") })] : []), copy("correction")] }]}/>
      {field.help && <p className="care-note">{field.help}</p>}
      {field.options && <div className="care-guide-options">{field.options.map(o => <button type="button" key={o.value} className="care-small-button" aria-pressed={o.value === field.value} onClick={() => { field.set(o.value); setProposal(null) }}>{o.label}</button>)}</div>}
      {field.type === "date" && <><p className="care-note">{copy("date")} {t("zone", { zone })}</p><label>{t("pickDate")}<input type="date" value={field.value} onChange={e => field.set(e.target.value)}/></label><div className="care-audio-actions">{RELATIVE.map(([key, offset]) => <button type="button" className="care-small-button" key={key} onClick={() => void relative(t(key), offset)}>{t(key)}</button>)}</div></>}
      {!field.required && <button type="button" className="care-small-button" onClick={() => { field.set(""); setProposal(null) }}>{copy("unknown")}</button>}
      <CareDictation key={field.id} context={{ form, draftId, field: field.id, revision }} revisionKey={`${revisionKey}:${selected}:${disabled}`} onUse={result => void interpret(result)}/>
      {error && <p role="alert" className="care-alert">{error}</p>}
      {proposal && <div className="care-assist-review"><p><strong>{t("proposed")}</strong> {proposal.value || t("notInformed")}</p><p>{proposal.explanation}</p><CareReader label={t("listenProposal")} sections={[{ title: field.label, lines: [proposal.value, proposal.explanation, copy("review")] }]}/><button type="button" className="care-btn" onClick={() => { if (proposal.reference) onEvidence?.(proposal.reference); field.set(proposal.value); setProposal(null) }}>{copy("apply")}</button><button type="button" className="care-small-button" onClick={() => setProposal(null)}>{t("discardProposal")}</button></div>}
    </fieldset>
  </details>
}
