"use client"

import { ConsultationProgress } from "./consultation-context"
import { SavedPatientContext } from "./saved-patient-context"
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
import { ClinicalSummaryReview } from "@/components/consultations/clinical-summary-review"
import type { NewConsultationPatientInput } from "@/lib/consultations/types"
import { MAX_RECORDING_SECONDS, type InputMode } from "@/lib/metrics/types"

/**
 * Flujo de nueva consulta (Sesión 5; minimización legal en Sesión 8):
 * draft → summarized.
 *
 * Pasos: datos opcionales del paciente → crear draft → consentimiento verbal
 * explícito → grabación → transcripción EFÍMERA → redacción/confirmación del
 * RESUMEN CLÍNICO. La transcripción literal nunca se persiste: vive solo en
 * el estado del cliente y se descarta al confirmar el resumen. El flujo
 * termina ahí: NO se dispara ningún análisis de IA (gateado por otra
 * confirmación explícita en la pantalla de detalle).
 */

type FlowStep = "patient" | "record" | "review" | "done"

export function NewConsultationFlow() {
  const [step, setStep] = useState<FlowStep>("patient")
  const [patient, setPatient] = useState<NewConsultationPatientInput>({})
  const [consultationId, setConsultationId] = useState<string | null>(null)
  const [consentConfirmed, setConsentConfirmed] = useState(false)
  // Transcripción EFÍMERA: vive solo acá, nunca se persiste (minimización legal).
  const [transcript, setTranscript] = useState("")
  // Métrica técnica de uso (Sesión 14): modalidad de carga + duración de
  // grabación. No es dato clínico; no se guarda audio ni transcripción.
  const [inputMode, setInputMode] = useState<InputMode>("unknown")
  const [recordingDurationSeconds, setRecordingDurationSeconds] = useState(0)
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

  // Audio ⇒ llega meta con la duración (inputMode "audio"); carga manual ⇒ sin
  // meta (inputMode "manual", duración 0). Métrica técnica, no dato clínico.
  const handleTranscription = (text: string, meta?: { durationSeconds: number }) => {
    setTranscript(text)
    if (meta) {
      setInputMode("audio")
      // Validación defensiva de límites antes de enviar al backend.
      const seconds = Math.floor(meta.durationSeconds)
      setRecordingDurationSeconds(Math.min(Math.max(seconds, 0), MAX_RECORDING_SECONDS))
    } else {
      setInputMode("manual")
      setRecordingDurationSeconds(0)
    }
    setStep("review")
  }

  const confirmSummary = async (clinicalSummary: string) => {
    const response = await fetch(`/api/consultations/${consultationId}/summary`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      // Junto al resumen (único contenido clínico) viaja la métrica técnica de
      // uso. El backend la valida de nuevo defensivamente.
      body: JSON.stringify({ clinicalSummary, inputMode, recordingDurationSeconds }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(data?.error ?? "No se pudo confirmar el resumen clínico")
    }
    // Minimización legal: descartamos la transcripción literal del estado del
    // cliente apenas se persiste el resumen. Nunca se guardó ni se envió a la
    // base de datos.
    setTranscript("")
    setManualText("")
    setStep("done")
  }

  const renderStep = () => {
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
          <p className="text-sm text-muted-foreground">
            Si el DNI ya existe en tu registro, se reutiliza esa ficha y se actualiza con los datos que
            completes.
          </p>
          <div className="flex justify-end">
            <Button onClick={createDraft} disabled={isCreating}>
              {isCreating
                ? "Creando consulta..."
                : Object.values(patient).some((v) => Boolean(v?.trim()))
                  ? "Crear consulta y continuar"
                  : "Continuar sin identificar"}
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
              Antes de grabar, confirmá que el paciente dio consentimiento verbal para registrar y transcribir
              la consulta. El audio no se almacena: se usa únicamente para generar la transcripción.
            </AlertDescription>
          </Alert>

          <div className="flex items-start gap-3 rounded-md border p-4">
            <Checkbox
              id="consent"
              checked={consentConfirmed}
              onCheckedChange={(checked) => setConsentConfirmed(checked === true)}
            />
            <Label htmlFor="consent" className="cursor-pointer leading-snug">
              Confirmo que el paciente dio <strong>consentimiento verbal</strong> para registrar y transcribir
              esta consulta.
            </Label>
          </div>

          <VoiceRecorder onTranscription={handleTranscription} disabled={!consentConfirmed} />

          {!manualMode ? (
            <div className="text-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setManualMode(true)}
                disabled={!consentConfirmed}
              >
                <Keyboard className="mr-2 h-4 w-4" />
                Escribir consulta
              </Button>
            </div>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Transcripción manual</CardTitle>
                <CardDescription>
                  Escribí o pegá el texto de la consulta. Se tratará como transcripción temporal para
                  construir el resumen clínico; no se guarda.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Label htmlFor="manual-consultation">Texto temporal de la consulta</Label>
                <Textarea
                  id="manual-consultation"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  rows={8}
                  placeholder="Texto de la consulta..."
                />
                <div className="flex flex-wrap justify-end gap-2">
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
      return <ClinicalSummaryReview transcript={transcript} onConfirm={confirmSummary} />
    }

    return (
      <Card className="border-green-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-green-700">
            <CheckCircle className="h-5 w-5" />
            Resumen clínico confirmado
          </CardTitle>
          <CardDescription>
            La consulta quedó en estado <Badge variant="outline">Resumen confirmado</Badge> y está lista para
            el análisis clínico orientativo en la siguiente etapa. La transcripción literal no se guardó. No
            se ejecutó ningún análisis de IA.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {consultationId && (
            <Button asChild variant="outline">
              <Link href={`/consultations/${consultationId}`}>Ver consulta</Link>
            </Button>
          )}
          <Button asChild>
            <Link href="/">Volver al inicio</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }
  return (
    <div className="space-y-6">
      <ConsultationProgress current={step === "patient" ? 0 : step === "record" ? 1 : 2} />
      {consultationId && <SavedPatientContext consultationId={consultationId} />}
      {step !== "patient" && (
        <p className="text-sm text-muted-foreground">
          {step === "done"
            ? "Resumen guardado en la consulta. El análisis y la validación médica siguen pendientes."
            : "El audio y el texto temporal se mantienen solo en esta pestaña. Se pierden al cerrar o recargar."}
        </p>
      )}
      {renderStep()}
    </div>
  )
}
