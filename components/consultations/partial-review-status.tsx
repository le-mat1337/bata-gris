"use client"

import { useState } from "react"
import type { usePartialReview } from "@/hooks/use-partial-review"
import { unpackReview } from "@/lib/consultations/partial-review"
import { guidedText } from "@/lib/consultations/guided-review"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import { REQUIRED_SECTION_KEYS, SECTION_LABELS } from "@/lib/schemas/clinical-validation"
import { reviewStatus, type SectionReviewState } from "@/lib/consultations/review"
import { Button } from "@/components/ui/button"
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

export function PartialReviewStatus({
  review,
  analysis,
  paused,
  compact = false,
}: {
  review: ReturnType<typeof usePartialReview>
  analysis: ClinicalAnalysis
  paused: boolean
  compact?: boolean
}) {
  const [confirm, setConfirm] = useState<"discard" | "restart" | null>(null)
  const candidate = review.candidate
  const remote = candidate?.content ? unpackReview(candidate.content, candidate.originalTexts) : null
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const expiry = review.remote?.expiresAt
  const expiring = review.expiring
  const describe = (section: SectionReviewState) => {
    let text = `${reviewStatus(section)}\n${section.editedText}\n${section.note}`
    if (section.rejectionDraft !== undefined) text += `\nDescarte sin confirmar: ${section.rejectionDraft}`
    if (section.draft) {
      text += `\nBorrador sin confirmar:\n${guidedText(section.draft, analysis)}`
      if (section.draft.sectionKey === "resumenClinico" && section.draft.fragment) {
        text += `\nCorrección de fragmento pendiente: ${section.draft.fragment.replacement}`
      }
    }
    return text
  }
  return (
    <section
      aria-label="Guardado de revisión pendiente"
      className={
        compact ? "space-y-2 break-words text-sm" : "space-y-3 rounded-xl border bg-card p-4 break-words"
      }
    >
      <p role="status">
        {review.busy
          ? "Comprobando / guardando revisión pendiente…"
          : review.mode === "ready" && review.dirty
            ? "Cambios sin guardar"
            : review.message}
      </p>
      <details>
        <summary className="text-sm text-primary">Recuperación y opciones de revisión</summary>
        {expiry && (
          <p className="text-sm">
            {expiring ? "Vence dentro de las próximas 24 horas. " : ""}Vencimiento:{" "}
            {new Date(expiry).toLocaleString()} ({timezone}). La revisión pendiente no es un informe validado.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {review.mode === "ready" && (
            <>
              <Button variant="outline" disabled={review.busy || paused} onClick={() => void review.save()}>
                Guardar revisión pendiente
              </Button>
              {review.remote?.state === "active" && (
                <Button
                  variant="outline"
                  disabled={review.busy || paused}
                  onClick={() => setConfirm("discard")}
                >
                  Descartar revisión pendiente
                </Button>
              )}
            </>
          )}
          {review.mode === "blocked" && (
            <Button variant="outline" disabled={review.busy || paused} onClick={() => void review.read()}>
              Consultar versión guardada
            </Button>
          )}
        </div>
      </details>
      {candidate && !paused && (
        <div className="space-y-3">
          <h3 className="font-semibold">Comparación con la versión guardada</h3>
          <p>
            Tu versión local permanece en el editor. Revisá ambas antes de elegir; no se fusionan
            automáticamente.
          </p>
          {remote ? (
            <details>
              <summary className="min-h-11 cursor-pointer py-2">Ver decisiones y textos guardados</summary>
              {REQUIRED_SECTION_KEYS.map((key) => (
                <div key={key} className="my-3">
                  <h4 className="font-semibold">{SECTION_LABELS[key]}</h4>
                  <p className="whitespace-pre-wrap">{describe(remote.sections[key])}</p>
                </div>
              ))}
              <p className="whitespace-pre-wrap">Notas generales: {remote.notes}</p>
            </details>
          ) : (
            <p>No hay contenido parcial recuperable.</p>
          )}
          {["active", "empty"].includes(candidate.state) ? (
            <div className="flex flex-wrap gap-2">
              <Button disabled={review.busy} onClick={() => review.resolve(false)}>
                Descartar cambios locales y cargar guardada
              </Button>
              <Button variant="outline" disabled={review.busy} onClick={() => review.resolve(true)}>
                Comparé: conservar mi trabajo
              </Button>
            </div>
          ) : (
            ["expired", "discarded"].includes(candidate.state) && (
              <Button disabled={review.busy} onClick={() => setConfirm("restart")}>
                Iniciar revisión vacía
              </Button>
            )
          )}
        </div>
      )}
      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "restart" ? "¿Iniciar una revisión vacía?" : "¿Descartar la revisión pendiente?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Se perderán las decisiones y los textos parciales, incluidos los cambios locales. No hay
              papelera. La consulta, el paciente, el resumen confirmado y el análisis original se conservan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir revisando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirm === "restart") void review.restart()
                else void review.discard()
                setConfirm(null)
              }}
            >
              Confirmar {confirm === "restart" ? "inicio vacío" : "descarte"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
