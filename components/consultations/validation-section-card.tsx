"use client"

import type { ReactNode } from "react"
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

export interface SectionReviewState {
  action: ValidationAction | null
  editedText: string
  note: string
}

export const INITIAL_SECTION_STATE: SectionReviewState = { action: null, editedText: "", note: "" }

const STATUS_BADGES: Record<ValidationAction | "pending", { label: string; className: string }> = {
  pending: { label: "Pendiente de revisión", className: "bg-slate-100 text-slate-600 border-slate-300" },
  accepted: { label: "Aceptada", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  edited: { label: "Editada", className: "bg-teal-50 text-teal-700 border-teal-200" },
  rejected: { label: "Rechazada", className: "bg-red-50 text-red-700 border-red-200" },
}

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
  onChange,
}: ValidationSectionCardProps) {
  const status = state.action ?? "pending"
  const statusBadge = STATUS_BADGES[status]

  const setAction = (action: ValidationAction) => {
    onChange({
      ...state,
      action,
      // Al entrar a editar por primera vez se precarga el original.
      editedText: action === "edited" && !state.editedText ? originalText : state.editedText,
    })
  }

  return (
    <Card className={BORDER_STYLES[status]}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {icon}
            {label}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <AiBadge />
            <Badge variant="outline" className={statusBadge.className}>
              {statusBadge.label}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-3">{originalContent}</div>

        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button
            type="button"
            size="sm"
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
            variant={state.action === "rejected" ? "destructive" : "outline"}
            disabled={disabled}
            onClick={() => setAction("rejected")}
          >
            <X className="mr-1 h-4 w-4" />
            Rechazar
          </Button>
        </div>

        {state.action === "edited" && (
          <div className="space-y-1.5">
            <Label htmlFor={`edited-${sectionKey}`}>Versión editada por el médico</Label>
            <Textarea
              id={`edited-${sectionKey}`}
              value={state.editedText}
              onChange={(event) => onChange({ ...state, editedText: event.target.value })}
              rows={Math.min(14, Math.max(4, originalText.split("\n").length + 1))}
              disabled={disabled}
            />
            {!state.editedText.trim() && (
              <p className="text-xs text-red-600">La versión editada no puede estar vacía.</p>
            )}
          </div>
        )}

        {state.action === "rejected" && (
          <div className="space-y-1.5">
            <Label htmlFor={`note-${sectionKey}`}>Motivo del rechazo (obligatorio)</Label>
            <Textarea
              id={`note-${sectionKey}`}
              value={state.note}
              onChange={(event) => onChange({ ...state, note: event.target.value })}
              placeholder="Motivo o nota breve del rechazo de esta sección"
              rows={3}
              disabled={disabled}
            />
            {!state.note.trim() && (
              <p className="text-xs text-red-600">El rechazo requiere un motivo o nota breve.</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
