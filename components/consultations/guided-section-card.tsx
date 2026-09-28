"use client"
import { guidedReviewSchema } from "@/lib/schemas/guided-review"
import { useState, type ReactNode } from "react"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import type { SectionKey } from "@/lib/schemas/clinical-validation"
import type { SectionReviewState } from "@/lib/consultations/review"
import { isResolved, reviewStatus } from "@/lib/consultations/review"
import { initialGuided, guidedIssue, guidedText, allExcluded } from "@/lib/consultations/guided-review"
import { AnalysisSectionContent } from "./analysis-section-content"
import { GuidedSectionEditor, Reason } from "./guided-section-editor"
import { ValidationSectionCard } from "./validation-section-card"
import { sectionOriginalToText } from "@/lib/consultations/section-text"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

export function GuidedSectionCard({
  sectionKey: key,
  label,
  icon,
  analysis,
  state,
  onChange,
  disabled,
}: {
  sectionKey: SectionKey
  label: string
  icon: ReactNode
  analysis: ClinicalAnalysis
  state: SectionReviewState
  onChange: (s: SectionReviewState) => void
  disabled: boolean
}) {
  const [history, setHistory] = useState<SectionReviewState[]>([])
  const [error, setError] = useState("")
  const change = (next: SectionReviewState) => {
    if (next.draft && !guidedReviewSchema.safeParse(next.draft).success) {
      setError("La edición supera los límites de tamaño. El contenido anterior se conservó.")
      return
    }
    setHistory((h) => [...h.slice(-19), structuredClone(state)])
    setError("")
    onChange(next)
  }
  const legacy =
    state.action === "edited" && !state.guided && !state.draft && state.rejectionDraft === undefined
  const original = sectionOriginalToText(key, analysis)
  const start = () =>
    change({
      ...state,
      rejectionDraft: undefined,
      draft: structuredClone(state.guided ?? initialGuided(key, analysis)),
    })
  const accept = () => {
    if (
      (state.guided || state.action === "rejected" || state.draft) &&
      !window.confirm(
        "La versión final volverá a usar la propuesta original. Podés deshacer este cambio durante la sesión. ¿Continuar?",
      )
    )
      return
    change({ ...state, action: "accepted", guided: undefined, draft: undefined, rejectionDraft: undefined })
  }
  const confirm = () => {
    if (!state.draft) return
    const issue = guidedIssue(state.draft)
    if (issue) {
      setError(issue)
      return
    }
    if (allExcluded(state.draft)) {
      setError(
        "Excluiste todos los elementos. Usá Descartar propuesta para confirmar el motivo de la sección.",
      )
      return
    }
    const text = guidedText(state.draft, analysis)
    if (text.length > 20000) {
      setError("La sección supera los 20.000 caracteres. Acortá los textos.")
      return
    }
    change({ ...state, action: "edited", guided: state.draft, draft: undefined, editedText: text })
  }
  if (legacy)
    return (
      <div className="space-y-3">
        <ValidationSectionCard
          sectionKey={key}
          label={label}
          icon={icon}
          originalContent={<AnalysisSectionContent sectionKey={key} analysis={analysis} />}
          originalText={original}
          state={state}
          onChange={onChange}
          disabled={disabled}
          guided
          expanded
          onToggle={() => {}}
        />
        <p className="text-sm">
          Esta edición anterior se guardó como texto. Se conserva sin convertirla automáticamente.
        </p>
        <Button
          variant="outline"
          disabled={disabled}
          onClick={() => {
            if (
              window.confirm(
                "Los controles partirán del análisis original. Tu edición anterior se conserva hasta confirmar. ¿Continuar?",
              )
            )
              start()
          }}
        >
          Editar con controles
        </Button>
      </div>
    )
  return (
    <section
      id={`review-${key}`}
      className={`min-w-0 rounded-xl border bg-white p-4 sm:p-5 ${isResolved(state) ? "border-teal-300" : "border-amber-300"}`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 id={`heading-${key}`} tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold">
          {icon}
          {label}
        </h3>
        <Badge variant="outline">
          {state.rejectionDraft !== undefined
            ? "Descarte sin confirmar"
            : state.draft
              ? "Edición sin confirmar"
              : reviewStatus(state)}
        </Badge>
      </div>
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button
            variant={state.action === "accepted" && !state.draft ? "default" : "outline"}
            aria-label="Aceptar propuesta"
            onClick={accept}
          >
            Aceptar
          </Button>
          <Button
            variant={state.draft ? "secondary" : "outline"}
            aria-label="Editar propuesta"
            disabled={!!state.draft}
            onClick={start}
          >
            {key === "disclaimer" ? "Agregar observación" : "Editar"}
          </Button>
          <Button
            variant="outline"
            aria-label="Descartar propuesta"
            onClick={() => {
              if (state.draft && !window.confirm("Se descartará el borrador abierto. ¿Continuar?")) return
              change({ ...state, draft: undefined, rejectionDraft: state.note })
            }}
          >
            Descartar
          </Button>
          {history.length > 0 && (
            <Button
              variant="ghost"
              onClick={() => {
                onChange(history[history.length - 1])
                setHistory((h) => h.slice(0, -1))
                setError("")
              }}
            >
              Deshacer
            </Button>
          )}
        </div>
        {state.rejectionDraft !== undefined ? (
          <div className="space-y-3">
            <Reason
              label="Motivo del descarte de la sección"
              value={state.rejectionDraft}
              onChange={(rejectionDraft) => onChange({ ...state, rejectionDraft })}
            />
            <Button
              disabled={!state.rejectionDraft.trim()}
              onClick={() => {
                change({
                  ...state,
                  action: "rejected",
                  guided: undefined,
                  draft: undefined,
                  note: state.rejectionDraft ?? "",
                  rejectionDraft: undefined,
                })
              }}
            >
              Confirmar descarte
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                change({ ...state, rejectionDraft: undefined })
              }}
            >
              Cancelar descarte
            </Button>
          </div>
        ) : null}
        {state.draft ? (
          <>
            <details>
              <summary className="cursor-pointer text-sm text-primary">
                Comparar con la propuesta original
              </summary>
              <div className="mt-3 space-y-3">
                <AnalysisSectionContent sectionKey={key} analysis={analysis} />
              </div>
            </details>
            <GuidedSectionEditor value={state.draft} onChange={(draft) => change({ ...state, draft })} />
            <p className="text-xs text-muted-foreground">
              Cambios del médico posteriores al análisis. No regeneran las otras propuestas ni modifican el
              resumen guardado.
            </p>
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <Button onClick={confirm}>Confirmar cambios</Button>
              <Button variant="outline" onClick={() => change({ ...state, draft: undefined })}>
                Cancelar edición
              </Button>
            </div>
          </>
        ) : state.action === "edited" ? (
          <>
            <p className="text-sm font-medium text-primary">Versión revisada por el médico</p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{state.editedText}</p>
            <details>
              <summary className="text-sm text-primary">Ver propuesta original</summary>
              <AnalysisSectionContent sectionKey={key} analysis={analysis} />
            </details>
          </>
        ) : state.action === "rejected" ? (
          <p>Sección descartada: {state.note}</p>
        ) : (
          <>
            <p className="text-sm font-medium text-primary">
              {state.action === "accepted"
                ? "Propuesta aceptada por el médico"
                : "Propuesta de IA · requiere tu decisión"}
            </p>
            <div className="space-y-3 text-sm leading-relaxed">
              <AnalysisSectionContent sectionKey={key} analysis={analysis} />
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </fieldset>
    </section>
  )
}
