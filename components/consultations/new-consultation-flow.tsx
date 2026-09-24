"use client"

import { RegistryList, Identity, type PatientIdentity } from "@/components/patients/registry-list"
import { patientInputSchema } from "@/lib/patients/schema"
import { ConsultationProgress } from "./consultation-context"
import { SavedPatientContext } from "./saved-patient-context"
import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useWorkProtection } from "./work-protection"
import { readConsultation } from "@/lib/consultations/reconcile"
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

export function NewConsultationFlow({ existingId }: { existingId?: string }) {
  const router = useRouter()
  const creating = useRef(false)
  const [creationUncertain, setCreationUncertain] = useState(false)
  const [audioWork, setAudioWork] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [step, setStep] = useState<FlowStep>(existingId ? "record" : "patient")
  const [patientMode, setPatientMode] = useState<"new" | "existing" | "anonymous">("new")
  const [selected, setSelected] = useState<PatientIdentity | null>(null)
  const [matches, setMatches] = useState(false)
  const [patient, setPatient] = useState<NewConsultationPatientInput>({})
  const [consultationId, setConsultationId] = useState<string | null>(existingId ?? null)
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

  useWorkProtection(
    step !== "done" &&
      (audioWork || isCreating || !!manualText || !!transcript || Object.values(patient).some(Boolean)),
  )

  const changeMode = (manual: boolean) => {
    if (!consentConfirmed || manual === manualMode) return
    if (
      (audioWork || manualText) &&
      !window.confirm(
        "¿Cambiar de modalidad y descartar el material temporal? La grabación se detendrá. Se conservan la consulta y su paciente.",
      )
    )
      return
    setManualText("")
    setManualMode(manual)
  }

  const createDraft = async (confirmDocumentMatch = false) => {
    if (creating.current || creationUncertain || consultationId) return
    if (patientMode === "existing" && !selected) {
      setError("Seleccioná una ficha para continuar")
      return
    }
    if (patientMode === "new" && !patientInputSchema.safeParse(patient).success) {
      setError("Revisá la fecha, el email y la longitud de los campos")
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    creating.current = true
    setIsCreating(true)
    setError(null)
    try {
      const response = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient:
            patientMode === "existing"
              ? { kind: "existing", patientId: selected!.id }
              : patientMode === "anonymous" || !Object.values(patient).some((v) => Boolean(v?.trim()))
                ? { kind: "anonymous" }
                : { kind: "new", data: patient, confirmDocumentMatch },
        }),
        signal: AbortSignal.timeout(20000),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        if (data?.code === "document_match") setMatches(true)
        if (response.status >= 500) setCreationUncertain(true)
        throw new Error(data?.error ?? "No se pudo crear la consulta")
      }
      if (!data?.consultationId) {
        setCreationUncertain(true)
        throw new Error("Respuesta de creación incompleta")
      }
      setConsultationId(data.consultationId)
      router.replace(`/consultations/${data.consultationId}`)
    } catch (err) {
      if (err instanceof Error && ["TimeoutError", "TypeError", "AbortError"].includes(err.name))
        setCreationUncertain(true)
      setError(err instanceof Error ? err.message : "No se pudo crear la consulta")
    } finally {
      creating.current = false
      setIsCreating(false)
    }
  }

  // Audio ⇒ llega meta con la duración (inputMode "audio"); carga manual ⇒ sin
  // meta (inputMode "manual", duración 0). Métrica técnica, no dato clínico.
  const handleTranscription = (text: string, meta?: { durationSeconds: number }) => {
    if (
      !meta &&
      audioWork &&
      !window.confirm("¿Continuar con el texto y descartar el audio temporal? La grabación se detendrá.")
    )
      return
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
    if (!consultationId) return
    const verify = async () => {
      const current = await readConsultation(consultationId)
      if (current.status === "draft") return false
      if (current.clinical_summary === clinicalSummary) return true
      setConflict(true)
      throw new Error(
        "La consulta cambió en otra pestaña. Tu texto sigue aquí, pero no reemplazará el resumen guardado. Abrí el estado guardado para revisarlo.",
      )
    }
    if (!(await verify())) {
      try {
        const response = await fetch(`/api/consultations/${consultationId}/summary`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clinicalSummary, inputMode, recordingDurationSeconds }),
          signal: AbortSignal.timeout(20000),
        })
        if (!response.ok)
          throw new Error("No se pudo confirmar el resumen clínico. Comprobá el estado antes de reintentar.")
      } catch (error) {
        if (!(await verify())) throw error
      }
    }
    // Minimización legal: descartamos la transcripción literal del estado del
    // cliente apenas se persiste el resumen. Nunca se guardó ni se envió a la
    // base de datos.
    setTranscript("")
    setManualText("")
    setStep("done")
    router.refresh()
  }

  const renderStep = () => {
    if (step === "patient") {
      return (
        <div className="space-y-6">
          <div role="group" aria-label="Identificación del paciente" className="flex flex-wrap gap-3">
            {(
              [
                ["existing", "Buscar paciente"],
                ["new", "Paciente nuevo"],
                ["anonymous", "Sin identificar"],
              ] as const
            ).map(([mode, label]) => (
              <Button
                key={mode}
                variant={patientMode === mode ? "default" : "outline"}
                aria-pressed={patientMode === mode}
                disabled={isCreating || creationUncertain}
                onClick={() => {
                  setPatientMode(mode)
                  setError("")
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          {patientMode === "existing" && (
            <RegistryList
              kind="patients"
              scope="consultation-select"
              disabled={isCreating || creationUncertain}
              onSelect={setSelected}
            />
          )}
          {patientMode === "existing" && selected && (
            <div role="status" className="rounded-xl border bg-accent p-4">
              <p>Ficha seleccionada. Iniciar la consulta no modifica sus datos.</p>
              <Identity patient={selected} />
            </div>
          )}
          {patientMode === "anonymous" && <p>La consulta se creará sin paciente asociado.</p>}
          {patientMode === "new" && (
            <PatientBasicForm
              value={patient}
              onChange={setPatient}
              disabled={isCreating || creationUncertain}
            />
          )}
          {matches && (
            <section className="space-y-3">
              <h2 className="text-xl font-semibold">Coincidencias de documento</h2>
              <Button
                variant="outline"
                disabled={isCreating || creationUncertain}
                onClick={() => {
                  if (
                    window.confirm(
                      "¿Crear una ficha separada con el mismo DNI e iniciar la consulta? No se fusionarán registros ni historiales.",
                    )
                  )
                    void createDraft(true)
                }}
              >
                Crear ficha separada con este documento
              </Button>
              <RegistryList
                key={patient.dni}
                disabled={isCreating || creationUncertain}
                kind="patients"
                initialQuery={patient.dni}
                scope="consultation-matches"
                onSelect={(p) => {
                  setSelected(p)
                  setPatientMode("existing")
                  setMatches(false)
                  setError("")
                }}
              />
            </section>
          )}
          {creationUncertain && (
            <Alert>
              <AlertDescription>
                La creación pudo completarse. Para evitar duplicados, revisá{" "}
                <Link className="underline" href="/consultations">
                  Consultas
                </Link>{" "}
                y abrí el borrador existente antes de iniciar otra consulta.
              </AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <p className="text-sm text-muted-foreground">
            Verificá la identidad. Seleccionar no modifica la ficha; sus cambios se guardan desde Editar
            ficha.
          </p>
          <div className="flex justify-end">
            <Button onClick={() => createDraft()} disabled={isCreating || creationUncertain}>
              {isCreating
                ? "Creando consulta..."
                : patientMode === "existing" ||
                    (patientMode === "new" && Object.values(patient).some((v) => Boolean(v?.trim())))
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

          <div role="group" aria-label="Modalidad de registro" className="grid gap-3 sm:grid-cols-2">
            <Button
              variant={!manualMode ? "default" : "outline"}
              aria-pressed={!manualMode}
              disabled={!consentConfirmed}
              onClick={() => changeMode(false)}
            >
              Grabar consulta
            </Button>
            <Button
              variant={manualMode ? "default" : "outline"}
              aria-pressed={manualMode}
              disabled={!consentConfirmed}
              onClick={() => changeMode(true)}
            >
              <Keyboard className="mr-2 h-4 w-4" />
              Escribir consulta
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Registrá la conversación con el micrófono o escribí material de referencia para redactar el
            resumen clínico.
          </p>
          {!manualMode ? (
            <VoiceRecorder
              onTranscription={handleTranscription}
              onWorkChange={setAudioWork}
              disabled={!consentConfirmed}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Escribir la consulta</CardTitle>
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
                  <Button variant="outline" onClick={() => changeMode(false)}>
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
      return (
        <>
          <ClinicalSummaryReview transcript={transcript} onConfirm={confirmSummary} />
          {conflict && (
            <Button asChild variant="outline">
              <Link href={`/consultations/${consultationId}`}>Abrir estado guardado</Link>
            </Button>
          )}
        </>
      )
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
            <Button asChild>
              <a href={`/consultations/${consultationId}#clinical-analysis`}>Continuar al análisis orientativo</a>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href="/">Volver al inicio</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }
  return (
    <div className="space-y-6">
      <ConsultationProgress current={step === "patient" ? 0 : step === "record" ? 1 : 2} />
      {consultationId && !existingId && <SavedPatientContext consultationId={consultationId} />}
      {existingId && step === "record" && (
        <Alert>
          <AlertTitle>Continuar esta consulta</AlertTitle>
          <AlertDescription>
            El borrador y su paciente están guardados. El material temporal de una sesión anterior no se
            recupera: podés volver a grabar o escribir aquí, sin crear otra consulta.
          </AlertDescription>
        </Alert>
      )}
      {step !== "patient" && (
        <p className="text-sm text-muted-foreground">
          {step === "done"
            ? "Resumen guardado en la consulta. El análisis y la validación médica siguen pendientes."
            : "Trabajo local: audio, transcripción y resumen sin confirmar se pierden al cerrar o recargar. El navegador puede no avisar, especialmente en celulares. No hay recuperación automática."}
        </p>
      )}
      {renderStep()}
    </div>
  )
}
