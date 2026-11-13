"use client"

import { useId, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { Check, ChevronRight, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { ConsultationDocument } from "@/lib/voice/contracts"
import { cn } from "@/lib/utils"
import { useWorkProtection } from "./work-protection"
import { ReviewSection, type SectionMark } from "./review-document"

type Diagnosis = ConsultationDocument["diagnoses"][number]

// Rótulo en voice.diagnosis.status.<estado>; el estado guardado no cambia (ADR-042).
const diagnosisStatuses = [
  // Rework L0: sin amarillo ni rojo, para no confundirse con la prioridad orientativa.
  { value: "confirmado", selected: "border-ok bg-ok-soft text-ok-ink" },
  { value: "provisional", selected: "border-dashed border-brand bg-brand-soft text-brand-ink" },
  { value: "descartado", selected: "border-neutral-border bg-neutral-soft text-neutral-ink" },
] as const

function DiagnosisStatus({ label, value, onChange }: { label: string; value: Diagnosis["status"]; onChange: (value: Diagnosis["status"]) => void }) {
  const name = useId()
  const tv = useTranslations("voice")
  return (
    <fieldset aria-label={label} className="flex min-w-0 flex-wrap gap-2">
      <legend className="sr-only">{label}</legend>
      {diagnosisStatuses.map((option) => {
        const checked = value === option.value
        return (
          <label
            key={option.value}
            className={cn(
              "relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control border px-3 text-body-sm font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
              checked ? option.selected : "border-line-strong bg-surface text-ink hover:bg-surface-muted",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
            />
            {checked && <Check aria-hidden="true" className="size-4" />}
            {tv(`diagnosis.status.${option.value}`)}
          </label>
        )
      })}
    </fieldset>
  )
}

export function DiagnosisReview({
  diagnoses,
  onChange,
  adding,
  onAddingChange,
  mark = null,
}: {
  diagnoses: Diagnosis[]
  onChange: (diagnoses: Diagnosis[]) => void
  adding: boolean
  onAddingChange: (adding: boolean) => void
  mark?: SectionMark
}) {
  const t = useTranslations("consultations.diagnoses")
  const tc = useTranslations("common.ui")
  const tv = useTranslations("voice")
  const [name, setName] = useState("")
  const [basis, setBasis] = useState("")
  const [status, setStatus] = useState<Diagnosis["status"]>("provisional")
  // Solo se contraen los que llegaron descartados: descartar uno no lo hace desaparecer de la vista.
  const [collapsed] = useState(() => diagnoses.flatMap((d, i) => (d.status === "descartado" ? [i] : [])))
  const addButton = useRef<HTMLButtonElement>(null)
  useWorkProtection(adding && !!(name.trim() || basis.trim()))

  function closeForm() {
    setName("")
    setBasis("")
    setStatus("provisional")
    onAddingChange(false)
    requestAnimationFrame(() => addButton.current?.focus())
  }
  const item = (diagnosis: Diagnosis, index: number) => (
    <li key={index} className="space-y-1 rounded-control border border-line p-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start">
        <h3 className="min-w-0 flex-1 whitespace-pre-wrap break-words py-2 text-body font-semibold">
          {diagnosis.name || t("unnamed")}
        </h3>
        <DiagnosisStatus
          label={t("statusOf", { number: index + 1 })}
          value={diagnosis.status}
          onChange={(status) => onChange(diagnoses.map((item, i) => (i === index ? { ...item, status } : item)))}
        />
      </div>
      <details className="text-body-sm">
        <summary className="inline-flex min-h-11 w-fit cursor-pointer items-center font-semibold text-brand-ink">
          {t.rich("viewBasis", {
            name: diagnosis.name || t("numbered", { number: index + 1 }),
            sr: (chunks) => <span className="sr-only">{chunks}</span>,
          })}
        </summary>
        <p className="whitespace-pre-wrap break-words text-ink-muted">
          {diagnosis.basis.trim() ? diagnosis.basis : t("noBasis")}
        </p>
      </details>
    </li>
  )
  const hidden = collapsed.filter((i) => i < diagnoses.length)
  return (
    <ReviewSection id="diagnosticos" title={tv("sections.diagnoses")} mark={mark} label={tv("sections.diagnoses")}>
      <p className="text-body-sm text-ink-muted">{t("intro")}</p>
      <ul className="space-y-3">{diagnoses.map((d, i) => (hidden.includes(i) ? null : item(d, i)))}</ul>
      {hidden.length > 0 && (
        <details className="group rounded-control border border-dashed border-line-strong">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-body-sm font-semibold text-ink-muted">
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-90" />
            {t("ruledOut", { count: hidden.length })} ·{" "}
            {hidden.map((i) => diagnoses[i].name || t("unnamed")).join(", ")}
          </summary>
          <ul className="space-y-3 p-3 pt-0">{hidden.map((i) => item(diagnoses[i], i))}</ul>
        </details>
      )}
      <Button
        ref={addButton}
        type="button"
        variant="outline"
        className={adding ? "hidden" : undefined}
        disabled={diagnoses.length >= 20}
        onClick={() => onAddingChange(true)}
      >
        <Plus aria-hidden="true" />
        {t("add")}
      </Button>
      {adding && (
        <form
          aria-label={t("add")}
          className="space-y-3 rounded-control border-2 border-brand p-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!name.trim() || diagnoses.length >= 20) return
            onChange([...diagnoses, { name: name.trim(), basis: basis.trim(), status }])
            closeForm()
          }}
        >
          <p className="text-block">{t("newTitle")}</p>
          <label className="block space-y-1.5 text-body-sm font-semibold">
            <span>{t("name")}</span>
            <Textarea autoResize rows={1} autoFocus required maxLength={2000} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="block space-y-1.5 text-body-sm font-semibold">
            <span>{t("basis")}</span>
            <Textarea autoResize rows={2} maxLength={2000} value={basis} onChange={(event) => setBasis(event.target.value)} />
          </label>
          <div className="space-y-1.5">
            <p className="text-body-sm font-semibold">{t("newStatus")}</p>
            <DiagnosisStatus label={t("newStatus")} value={status} onChange={setStatus} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!name.trim() || diagnoses.length >= 20}>
              {t("submit")}
            </Button>
            <Button type="button" variant="outline" onClick={closeForm}>
              {tc("cancel")}
            </Button>
          </div>
        </form>
      )}
    </ReviewSection>
  )
}
