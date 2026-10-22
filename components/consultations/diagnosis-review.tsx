"use client"

import { useId, useRef, useState } from "react"
import { Plus, Stethoscope } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { ConsultationDocument } from "@/lib/voice/contracts"
import { useWorkProtection } from "./work-protection"

type Diagnosis = ConsultationDocument["diagnoses"][number]

const diagnosisStatuses = [
  // Rework L0: sin amarillo ni rojo, para no confundirse con la prioridad orientativa.
  { value: "confirmado", label: "Confirmado", selected: "border-ok bg-ok text-white", idle: "border-line bg-white text-ink-muted hover:bg-surface-muted" },
  { value: "provisional", label: "Presuntivo", selected: "border-dashed border-brand bg-brand-soft text-brand-ink", idle: "border-line bg-white text-ink-muted hover:bg-surface-muted" },
  { value: "descartado", label: "Descartado", selected: "border-neutral bg-neutral-tint text-neutral-ink", idle: "border-line bg-white text-ink-muted hover:bg-surface-muted" },
] as const

function DiagnosisStatus({ label, value, onChange }: { label: string; value: Diagnosis["status"]; onChange: (value: Diagnosis["status"]) => void }) {
  const name = useId()
  return <fieldset aria-label={label} className="flex min-w-0 flex-wrap gap-2">
    <legend className="sr-only">{label}</legend>
    {diagnosisStatuses.map(option => <label key={option.value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 ${value === option.value ? option.selected : option.idle}`}>
      <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="size-4 shrink-0 accent-current" />{option.label}
    </label>)}
  </fieldset>
}

export function DiagnosisReview({ diagnoses, onChange, adding, onAddingChange }: {
  diagnoses: Diagnosis[]
  onChange: (diagnoses: Diagnosis[]) => void
  adding: boolean
  onAddingChange: (adding: boolean) => void
}) {
  const [name, setName] = useState("")
  const [basis, setBasis] = useState("")
  const [status, setStatus] = useState<Diagnosis["status"]>("provisional")
  const addButton = useRef<HTMLButtonElement>(null)
  useWorkProtection(adding && !!(name.trim() || basis.trim()))

  function closeForm() {
    setName(""); setBasis(""); setStatus("provisional")
    onAddingChange(false)
    requestAnimationFrame(() => addButton.current?.focus())
  }

  return <section aria-label="Diagnósticos" className="voice-section voice-section-colored tone-analysis">
    <h3 className="voice-section-title"><Stethoscope className="size-5" />Diagnósticos</h3>
    {diagnoses.map((diagnosis, index) => <article key={index} className="space-y-1 rounded-xl border border-border bg-white p-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start">
        <h4 className="min-w-0 flex-1 whitespace-pre-wrap break-words py-2 text-sm font-medium">{diagnosis.name || "Diagnóstico sin nombre"}</h4>
        <DiagnosisStatus label={`Estado del diagnóstico ${index + 1}`} value={diagnosis.status} onChange={status => onChange(diagnoses.map((item, i) => i === index ? { ...item, status } : item))} />
      </div>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer rounded py-2 text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Ver fundamento<span className="sr-only"> de {diagnosis.name || `diagnóstico ${index + 1}`}</span></summary>
        <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-muted-foreground">{diagnosis.basis.trim() ? diagnosis.basis : "Sin fundamento registrado."}</p>
      </details>
    </article>)}
    <Button tone="analysis" ref={addButton} type="button" variant="outline" className={adding ? "hidden" : undefined} disabled={diagnoses.length >= 20} onClick={() => onAddingChange(true)}><Plus className="size-4" />Agregar diagnóstico</Button>
    {adding && <form aria-label="Agregar diagnóstico" className="space-y-3 rounded-lg border bg-muted/20 p-4" onSubmit={event => {
      event.preventDefault()
      if (!name.trim() || diagnoses.length >= 20) return
      onChange([...diagnoses, { name: name.trim(), basis: basis.trim(), status }])
      closeForm()
    }}>
      <label className="block space-y-2 text-sm font-medium"><span>Nombre del diagnóstico</span><Textarea autoResize rows={1} autoFocus required maxLength={2000} value={name} onChange={event => setName(event.target.value)} /></label>
      <label className="block space-y-2 text-sm font-medium"><span>Fundamento (opcional)</span><Textarea autoResize rows={2} maxLength={2000} value={basis} onChange={event => setBasis(event.target.value)} /></label>
      <div className="space-y-2"><p className="text-sm font-medium">Estado del nuevo diagnóstico</p><DiagnosisStatus label="Estado del nuevo diagnóstico" value={status} onChange={setStatus} /></div>
      <div className="flex flex-wrap gap-2"><Button tone="analysis" type="submit" disabled={!name.trim() || diagnoses.length >= 20}>Agregar</Button><Button type="button" variant="outline" onClick={closeForm}>Cancelar</Button></div>
    </form>}
  </section>
}
