"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle, CalendarClock, CheckCircle2, Info, Loader2, Stethoscope } from "lucide-react"
import { isValidFollowUpDate, type InterconsultationDecision } from "@/lib/consultations/follow-up"

/**
 * Panel de seguimiento clínico (Sesión 13). Permite al médico registrar:
 * - Próxima consulta (Sí/No + fecha + nota).
 * - Decisión médica sobre la interconsulta/derivación sugerida por score.
 *
 * La sugerencia de interconsulta es ORIENTATIVA (derivada del score de triage IA)
 * y NUNCA reemplaza el criterio médico: la decisión final la toma el médico y
 * queda registrada como tal. No envía nada nuevo a OpenAI; persiste vía
 * PATCH /api/consultations/[id]/follow-up (sesión + RLS).
 */

interface ClinicalFollowUpPanelProps {
  consultationId: string
  /** Hay análisis IA con score (ai_generated/validated): habilita la interconsulta. */
  analysisAvailable: boolean
  initial: {
    followUpRequired: boolean | null
    followUpDate: string | null
    followUpNotes: string | null
    interconsultationDecision: InterconsultationDecision
    interconsultationSpecialty: string | null
    interconsultationNotes: string | null
  }
  suggestion: {
    suggestedByScore: boolean
    score: number | null
    threshold: number
  }
}

const DECISION_OPTIONS: Array<{ value: InterconsultationDecision; label: string }> = [
  { value: "pending", label: "Pendiente" },
  { value: "accepted", label: "Aceptar interconsulta / derivación" },
  { value: "dismissed", label: "Descartar sugerencia" },
  { value: "not_applicable", label: "No aplica" },
]

type FollowUpChoice = "" | "yes" | "no"

function todayIso(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    .toISOString()
    .slice(0, 10)
}

export function ClinicalFollowUpPanel({
  consultationId,
  analysisAvailable,
  initial,
  suggestion,
}: ClinicalFollowUpPanelProps) {
  const router = useRouter()
  const today = useMemo(() => todayIso(), [])

  const [followUpChoice, setFollowUpChoice] = useState<FollowUpChoice>(
    initial.followUpRequired === true ? "yes" : initial.followUpRequired === false ? "no" : "",
  )
  const [followUpDate, setFollowUpDate] = useState(initial.followUpDate ?? "")
  const [followUpNotes, setFollowUpNotes] = useState(initial.followUpNotes ?? "")
  const [decision, setDecision] = useState<InterconsultationDecision>(initial.interconsultationDecision)
  const [specialty, setSpecialty] = useState(initial.interconsultationSpecialty ?? "")
  const [notes, setNotes] = useState(initial.interconsultationNotes ?? "")

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleSave = async () => {
    setError(null)
    setSuccess(false)

    if (followUpChoice === "") {
      setError("Indicá si la consulta requiere una próxima consulta (Sí/No).")
      return
    }
    const required = followUpChoice === "yes"
    if (required && !followUpDate) {
      setError("Ingresá la fecha de la próxima consulta.")
      return
    }
    if (required && !isValidFollowUpDate(followUpDate)) {
      setError("La fecha de próxima consulta es inválida o anterior a hoy.")
      return
    }

    const payload = {
      followUp: {
        required,
        date: required ? followUpDate : null,
        notes: followUpNotes.trim() || null,
      },
      interconsultation: {
        decision: analysisAvailable ? decision : "not_applicable",
        specialty: analysisAvailable ? specialty.trim() || null : null,
        notes: analysisAvailable ? notes.trim() || null : null,
      },
    }

    setSaving(true)
    try {
      const response = await fetch(`/api/consultations/${consultationId}/follow-up`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error ?? "No se pudo guardar el seguimiento")
      }
      setSuccess(true)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el seguimiento")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarClock className="h-4 w-4 text-slate-500" />
          Seguimiento clínico
        </CardTitle>
        <CardDescription>
          Próxima consulta y decisión médica sobre interconsulta/derivación. Guardar una fecha no reserva un
          turno ni envía un recordatorio.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* ── Próxima consulta ──────────────────────────────────────────── */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-800">Próxima consulta</h3>
          <RadioGroup
            value={followUpChoice}
            onValueChange={(v) => setFollowUpChoice(v as FollowUpChoice)}
            className="flex flex-wrap gap-4"
          >
            <label className="flex items-center gap-2 text-sm" htmlFor="follow-up-yes">
              <RadioGroupItem id="follow-up-yes" value="yes" />
              Sí, requiere próxima consulta
            </label>
            <label className="flex items-center gap-2 text-sm" htmlFor="follow-up-no">
              <RadioGroupItem id="follow-up-no" value="no" />
              No requiere
            </label>
          </RadioGroup>
          {followUpChoice === "" && (
            <p className="text-xs text-slate-500">Sin seguimiento definido todavía.</p>
          )}

          {followUpChoice === "yes" && (
            <div className="space-y-2">
              <Label htmlFor="follow-up-date">Fecha de próxima consulta</Label>
              <Input
                id="follow-up-date"
                type="date"
                value={followUpDate}
                min={today}
                max="9999-12-31"
                onChange={(e) => setFollowUpDate(e.target.value)}
                disabled={saving}
                className="sm:max-w-xs"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="follow-up-notes">Nota de seguimiento (opcional)</Label>
            <Textarea
              id="follow-up-notes"
              value={followUpNotes}
              onChange={(e) => setFollowUpNotes(e.target.value)}
              placeholder="Ej.: control en 15 días, traer estudios…"
              maxLength={2000}
              rows={2}
              disabled={saving}
            />
          </div>
        </section>

        {/* ── Interconsulta / derivación ────────────────────────────────── */}
        <section className="space-y-3 border-t border-slate-100 pt-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Stethoscope className="h-4 w-4 text-slate-500" />
            Interconsulta / derivación
          </h3>

          {!analysisAvailable ? (
            <Alert className="border-slate-200 bg-slate-50 text-slate-700">
              <Info className="h-4 w-4" />
              <AlertDescription>
                La sugerencia de interconsulta estará disponible luego de generar el análisis clínico
                orientativo.
              </AlertDescription>
            </Alert>
          ) : suggestion.suggestedByScore ? (
            <Alert className="border-amber-200 bg-amber-50 text-amber-800">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Sugerencia del original IA (orientativa): el score de triage fue {suggestion.score}/4.
                Considerar interconsulta o derivación según criterio médico.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert className="border-slate-200 bg-slate-50 text-slate-700">
              <Info className="h-4 w-4" />
              <AlertDescription>
                Original IA sin sugerencia de interconsulta por score (score {suggestion.score}/4, umbral{" "}
                {suggestion.threshold}/4).
              </AlertDescription>
            </Alert>
          )}

          {analysisAvailable && (
            <>
              <div className="space-y-2">
                <Label>Decisión médica</Label>
                <RadioGroup
                  value={decision}
                  onValueChange={(v) => setDecision(v as InterconsultationDecision)}
                  className="gap-2"
                >
                  {DECISION_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className="flex items-center gap-2 text-sm"
                      htmlFor={`ic-${option.value}`}
                    >
                      <RadioGroupItem id={`ic-${option.value}`} value={option.value} />
                      {option.label}
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="ic-specialty">Especialidad / destino (opcional)</Label>
                  <Input
                    id="ic-specialty"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Ej.: cardiología, guardia…"
                    maxLength={200}
                    disabled={saving}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="ic-notes">Nota médica (opcional)</Label>
                  <Textarea
                    id="ic-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={2000}
                    rows={2}
                    disabled={saving}
                  />
                </div>
              </div>

              <p className="text-xs text-slate-500">
                La sugerencia proviene del triage original IA, incluso si fue editado o rechazado. No
                reemplaza el criterio médico. La decisión final queda registrada como decisión médica.
              </p>
            </>
          )}
        </section>

        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {success && !error && (
          <Alert className="border-emerald-200 bg-emerald-50 text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            <AlertDescription>Seguimiento guardado.</AlertDescription>
          </Alert>
        )}

        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Guardando…
              </>
            ) : (
              "Guardar seguimiento"
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
