"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ThumbsDown, ThumbsUp } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AI_FEEDBACK_COMMENT_MAX, type AiFeedbackRating } from "@/lib/schemas/ai-feedback"

/**
 * Feedback opcional del médico sobre el análisis IA (Sesión 18). Nunca bloquea
 * el flujo (validación, seguimiento, PDF). Editable: se puede cambiar de opinión.
 * El comentario se guarda en la consulta (RLS) y no viaja a OpenAI ni a logs.
 */
export function AiFeedbackPanel({
  consultationId,
  initial,
}: {
  consultationId: string
  initial: { rating: AiFeedbackRating | null; comment: string | null }
}) {
  const router = useRouter()
  const [rating, setRating] = useState<AiFeedbackRating | null>(initial.rating)
  const [comment, setComment] = useState(initial.comment ?? "")
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null)

  const dirty = rating !== initial.rating || (comment.trim() || "") !== (initial.comment ?? "")

  async function submit() {
    if (!rating) return
    setSaving(true)
    setMessage(null)
    try {
      const trimmed = comment.trim()
      const res = await fetch(`/api/consultations/${consultationId}/ai-feedback`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(trimmed ? { rating, comment: trimmed } : { rating }),
      })
      if (!res.ok) {
        setMessage({ kind: "error", text: "No se pudo guardar el feedback. Intentá de nuevo." })
        return
      }
      setMessage({ kind: "ok", text: "Feedback guardado. ¡Gracias!" })
      router.refresh()
    } catch {
      setMessage({ kind: "error", text: "No se pudo guardar el feedback. Intentá de nuevo." })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">¿Te resultó útil este análisis?</CardTitle>
        <CardDescription>
          Feedback opcional sobre el análisis generado por IA. No afecta el análisis ni la validación.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {message && (
          <Alert
            className={
              message.kind === "ok" ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
            }
          >
            <AlertDescription className={message.kind === "ok" ? "text-emerald-900" : "text-red-800"}>
              {message.text}
            </AlertDescription>
          </Alert>
        )}

        <div className="flex gap-2">
          <Button
            type="button"
            variant={rating === "useful" ? "default" : "outline"}
            size="sm"
            onClick={() => setRating("useful")}
            aria-pressed={rating === "useful"}
          >
            <ThumbsUp className="mr-1 h-4 w-4" />
            Útil
          </Button>
          <Button
            type="button"
            variant={rating === "not_useful" ? "default" : "outline"}
            size="sm"
            onClick={() => setRating("not_useful")}
            aria-pressed={rating === "not_useful"}
          >
            <ThumbsDown className="mr-1 h-4 w-4" />
            No útil
          </Button>
        </div>

        <details open={Boolean(initial.comment)}>
          <summary className="cursor-pointer text-sm text-slate-600 hover:text-slate-900">
            Agregar comentario (opcional)
          </summary>
          <Textarea
            id="ai-feedback-comment"
            aria-label="Comentario opcional sobre el análisis IA"
            className="mt-2"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={AI_FEEDBACK_COMMENT_MAX}
            rows={3}
            placeholder="¿Qué mejorarías del análisis?"
          />
        </details>

        <Button type="button" size="sm" onClick={submit} disabled={!rating || !dirty || saving}>
          {saving ? "Guardando…" : initial.rating ? "Actualizar feedback" : "Enviar feedback"}
        </Button>
      </CardContent>
    </Card>
  )
}
