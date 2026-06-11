"use client"

import { useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { CheckCircle, ShieldAlert, AlertTriangle, ArrowRight, Keyboard } from "lucide-react"
import { VoiceRecorder } from "@/components/voice-recorder"
import { PatientBasicForm } from "@/components/consultations/patient-basic-form"
import { TranscriptionReview } from "@/components/consultations/transcription-review"
import type { NewConsultationPatientInput } from "@/lib/consultations/types"

/**
 * Flujo de nueva consulta (Sesión 5): draft → transcribed.
 *
 * Pasos: datos opcionales del paciente → crear draft → consentimiento verbal
 * explícito → grabación → transcripción → revisión/corrección → confirmación
 * médica. El flujo termina ahí: NO se dispara ningún análisis de IA (eso es
 * la Sesión 6, gateado por otra confirmación explícita).
 */

type FlowStep = "patient" | "record" | "review" | "done"

export function NewConsultationFlow() {
  const [step, setStep] = useState<FlowStep>("patient")
  const [patient, setPatient] = useState<NewConsultationPatientInput>({})
  const [consultationId, setConsultationId] = useState<string | null>(null)
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  const [originalTranscript, setOriginalTranscript] = useState("")
  const [manualMode, setManualMode] = useState(false)
  const [manualText, setManualText] = useState("")
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const createDraft = async () => {
    setIsCreating(true)
    setError(null)
    try {
      const response = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error ?? "No se pudo crear la consulta")
      }
      setConsultationId(data.consultationId)
      setStep("record")
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la consulta")
    } finally {
      setIsCreating(false)
    }
  }

  const handleTranscription = (text: string) => {
    setOriginalTranscript(text)
    setStep("review")
  }

  const confirmTranscription = async (correctedTranscript: string) => {
    const response = await fetch(`/api/consultations/${consultationId}/transcription`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ originalTranscript, correctedTranscript }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(data?.error ?? "No se pudo confirmar la transcripción")
    }
    setStep("done")
  }

  if (step === "patient") {
    return (
      <div className="space-y-6">
        <PatientBasicForm value={patient} onChange={setPatient} disabled={isCreating} />
        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="flex justify-end">
          <Button onClick={createDraft} disabled={isCreating} className="bg-blue-600 hover:bg-blue-700">
            {isCreating ? "Creando consulta..." : "Crear consulta y continuar"}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      </div>
    )
  }

  if (step === "record") {
    return (
      <div className="space-y-6">
        <Alert className="border-amber-300 bg-amber-50">
          <ShieldAlert className="h-4 w-4 text-amber-600" />
          <AlertTitle className="text-amber-900">Consentimiento del paciente</AlertTitle>
          <AlertDescription className="text-amber-800">
            Antes de grabar, confirme que el paciente dio consentimiento verbal para registrar y transcribir la
            consulta. El audio no se almacena: se usa únicamente para generar la transcripción.
          </AlertDescription>
        </Alert>

        <div className="flex items-start gap-3 rounded-md border p-4">
          <Checkbox
            id="consent"
            checked={consentConfirmed}
            onCheckedChange={(checked) => setConsentConfirmed(checked === true)}
          />
          <Label htmlFor="consent" className="cursor-pointer leading-snug">
            Confirmo que el paciente dio <strong>consentimiento verbal</strong> para registrar y transcribir esta
            consulta.
          </Label>
        </div>

        <VoiceRecorder onTranscription={handleTranscription} disabled={!consentConfirmed} />

        {!manualMode ? (
          <div className="text-center">
            <Button variant="ghost" size="sm" onClick={() => setManualMode(true)} disabled={!consentConfirmed}>
              <Keyboard className="mr-2 h-4 w-4" />
              ¿Sin micrófono o sin OPENAI_API_KEY? Ingresar transcripción manualmente
            </Button>
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Transcripción manual</CardTitle>
              <CardDescription>
                Alternativa para entornos sin micrófono o sin clave de OpenAI: pegue o escriba el texto de la
                consulta. Se tratará como la transcripción original a revisar.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                rows={8}
                placeholder="Texto de la consulta..."
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setManualMode(false)}>
                  Cancelar
                </Button>
                <Button
                  onClick={() => handleTranscription(manualText.trim())}
                  disabled={!consentConfirmed || manualText.trim().length === 0}
                >
                  Usar este texto
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    )
  }

  if (step === "review") {
    return <TranscriptionReview originalTranscript={originalTranscript} onConfirm={confirmTranscription} />
  }

  return (
    <Card className="border-green-200">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-green-700">
          <CheckCircle className="h-5 w-5" />
          Transcripción confirmada
        </CardTitle>
        <CardDescription>
          La consulta quedó en estado <Badge variant="outline">Transcripción confirmada</Badge> y está lista para el
          análisis clínico en la siguiente etapa. No se ejecutó ningún análisis de IA.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex gap-3">
        {consultationId && (
          <Button asChild variant="outline">
            <Link href={`/consultations/${consultationId}`}>Ver consulta</Link>
          </Button>
        )}
        <Button asChild className="bg-blue-600 hover:bg-blue-700">
          <Link href="/">Volver al inicio</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
