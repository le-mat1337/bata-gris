"use client"

import { useRef, useState, type ReactNode } from "react"
import {
  INITIAL_SECTION_STATE,
  isResolved,
  reviewStatus,
  type SectionReviewState,
} from "@/lib/consultations/review"
export { INITIAL_SECTION_STATE, type SectionReviewState }
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Check, Pencil, X } from "lucide-react"
import { AiBadge } from "@/components/consultations/analysis-section-content"
import type { SectionKey, ValidationAction } from "@/lib/schemas/clinical-validation"

/**
 * Card de revisión de UNA sección del análisis IA (Sesión 7). Muestra el
 * contenido original (solo lectura, nunca se modifica) y las acciones
 * aceptar/editar/rechazar. Editar abre un textarea precargado con la versión
 * en texto del original; rechazar exige motivo o nota breve.
 */

const BORDER_STYLES: Record<ValidationAction | "pending", string> = {
  pending: "border-amber-300",
  accepted: "border-emerald-300",
  edited: "border-teal-300",
  rejected: "border-red-300",
}

interface ValidationSectionCardProps {
  sectionKey: SectionKey
  label: string
  icon: ReactNode
  /** Contenido original de la IA, renderizado (solo lectura). */
  originalContent: ReactNode
  /** Versión en texto del original: valor inicial del textarea al editar. */
  originalText: string
  state: SectionReviewState
  keepOriginalVisible?: boolean
  expanded: boolean
  onToggle: () => void
  disabled?: boolean
  onChange: (next: SectionReviewState) => void
}

export function ValidationSectionCard({
  sectionKey,
  label,
  icon,
  originalContent,
  originalText,
  state,
  disabled,
  expanded,
  keepOriginalVisible,
  onToggle,
  onChange,
}: ValidationSectionCardProps) {
  const status = isResolved(state) ? state.action! : "pending"
  const actionTrigger = useRef<HTMLElement | null>(null)
  const [requested, setRequested] = useState<ValidationAction | null>(null)

  const applyAction = (action: ValidationAction) => {
    onChange({
      ...state,
      action,
      // Al entrar a editar por primera vez se precarga el original.
      editedText:
        action === "edited" && state.action !== "edited" && !state.editedText
          ? originalText
          : state.editedText,
    })
  }

  const setAction = (action: ValidationAction) => {
    if (action === state.action) return
    if ((state.action === "edited" && state.editedText) || (state.action === "rejected" && state.note)) {
      actionTrigger.current = document.activeElement as HTMLElement | null
      setRequested(action)
    } else applyAction(action)
  }

  return (
    <Card id={`review-${sectionKey}`} className={`${BORDER_STYLES[status]} scroll-mt-6 min-w-0 break-words`}>
      <AlertDialog
        open={requested !== null}
        onOpenChange={(open) => {
          if (!open) setRequested(null)
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            actionTrigger.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cambiar la decisión de esta sección?</AlertDialogTitle>
            <AlertDialogDescription>
              La versión final usará la nueva decisión. Tu texto y motivo se conservarán en esta pestaña para
              volver a editarlos. El estado de guardado se indica junto al editor.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Conservar decisión</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (requested) applyAction(requested)
                setRequested(null)
              }}
            >
              Cambiar decisión
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <button
              id={`heading-${sectionKey}`}
              type="button"
              aria-expanded={expanded}
              aria-controls={`content-${sectionKey}`}
              onClick={onToggle}
              className="flex min-h-11 items-center gap-2 text-left"
            >
              {icon}
              {label} · {expanded ? "Contraer" : "Reabrir"}
            </button>
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <AiBadge />
            <Badge variant="outline">{reviewStatus(state)}</Badge>
          </div>
        </div>
      </CardHeader>
      {!expanded && keepOriginalVisible && (
        <CardContent className="space-y-3 text-base leading-relaxed">
          <p className="font-semibold">Original IA orientativo · alertas y limitaciones visibles</p>
          {originalContent}
        </CardContent>
      )}
      <CardContent
        id={`content-${sectionKey}`}
        hidden={!expanded}
        className="space-y-4 text-base leading-relaxed"
      >
        <div className="space-y-3">
          <p className="font-semibold">Original IA · orientativo</p>
          {originalContent}
        </div>

        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button
            type="button"
            size="sm"
            aria-pressed={state.action === "accepted"}
            variant={state.action === "accepted" ? "default" : "outline"}
            className={state.action === "accepted" ? "bg-emerald-600 hover:bg-emerald-700" : ""}
            disabled={disabled}
            onClick={() => setAction("accepted")}
          >
            <Check className="mr-1 h-4 w-4" />
            Aceptar
          </Button>
          <Button
            type="button"
            size="sm"
            aria-pressed={state.action === "edited"}
            variant={state.action === "edited" ? "default" : "outline"}
            className={state.action === "edited" ? "bg-teal-600 hover:bg-teal-700" : ""}
            disabled={disabled}
            onClick={() => setAction("edited")}
          >
            <Pencil className="mr-1 h-4 w-4" />
            Editar
          </Button>
          <Button
            type="button"
            size="sm"
            aria-pressed={state.action === "rejected"}
            variant={state.action === "rejected" ? "destructive" : "outline"}
            disabled={disabled}
            onClick={() => setAction("rejected")}
          >
            <X className="mr-1 h-4 w-4" />
            Descartar
          </Button>
        </div>

        {state.action === "edited" && (
          <div className="space-y-1.5">
            <Label htmlFor={`edited-${sectionKey}`}>Versión editada por el médico</Label>
            <Textarea
              id={`edited-${sectionKey}`}
              maxLength={20000}
              aria-invalid={!isResolved(state)}
              aria-describedby={`error-${sectionKey}`}
              value={state.editedText}
              onChange={(event) => onChange({ ...state, editedText: event.target.value })}
              rows={Math.min(14, Math.max(4, originalText.split("\n").length + 1))}
              disabled={disabled}
            />
            {(!state.editedText.trim() || state.editedText.trim().length > 20000) && (
              <p id={`error-${sectionKey}`} className="text-sm text-red-700">
                La versión editada debe tener entre 1 y 20.000 caracteres, sin contar espacios al inicio y al
                final.
              </p>
            )}
          </div>
        )}

        {state.action === "rejected" && (
          <div className="space-y-1.5">
            <Label htmlFor={`note-${sectionKey}`}>Motivo del rechazo (obligatorio)</Label>
            <Textarea
              id={`note-${sectionKey}`}
              maxLength={2000}
              aria-invalid={!isResolved(state)}
              aria-describedby={`error-${sectionKey}`}
              value={state.note}
              onChange={(event) => onChange({ ...state, note: event.target.value })}
              placeholder="Motivo o nota breve del rechazo de esta sección"
              rows={3}
              disabled={disabled}
            />
            {!state.note.trim() && (
              <p id={`error-${sectionKey}`} className="text-sm text-red-700">
                El rechazo requiere un motivo o nota breve.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
