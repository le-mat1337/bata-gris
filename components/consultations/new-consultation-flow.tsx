"use client"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ConsultationProgress } from "./consultation-context"
import { ClinicalSummaryReview } from "./clinical-summary-review"
import { ClinicalContextSelector, type ContextPreparation } from "./clinical-context-selector"
import { PatientSelection } from "./patient-selection"
import { VoiceRecorder } from "@/components/voice-recorder"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { useWorkProtection } from "./work-protection"
import { useConsultationTransition } from "@/hooks/use-consultation-transition"
import { readConsultation } from "@/lib/consultations/reconcile"
import { FileText, Mic, Sparkles } from "lucide-react"
import type { InputMode } from "@/lib/metrics/types"

export function NewConsultationFlow({
  existingId,
  initialSummary = "",
  summaryVersion = null,
  contextEnabled = false,
  patientName,
}: {
  existingId?: string
  initialSummary?: string
  summaryVersion?: string | null
  contextEnabled?: boolean
  patientName?: string
}) {
  const router = useRouter()
  const [stage, setStage] = useState<"record" | "review">(initialSummary ? "review" : "record")
  const [mode, setMode] = useState<"audio" | "manual">("audio")
  const [consent, setConsent] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [audioWork, setAudioWork] = useState(false)
  const [notes, setNotes] = useState("")
  const [transcript, setTranscript] = useState("")
  const [summary, setSummary] = useState(initialSummary)
  const [savedSummary, setSavedSummary] = useState(initialSummary)
  const [version, setVersion] = useState(summaryVersion)
  const [duration, setDuration] = useState(0)
  const [inputMode, setInputMode] = useState<InputMode>("manual")
  const [generation, setGeneration] = useState(0)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [count, setCount] = useState(0)
  const [audioEpoch, setAudioEpoch] = useState(0)
  const [conflict, setConflict] = useState(false)
  const lock = useRef(false)
  const context = useRef<ContextPreparation>(null)
  const transition = useConsultationTransition({
    id: existingId ?? "",
    from: "summarized",
    completed: ["ai_generated", "validated"],
    generation: true,
    onCompleted: () => router.refresh(),
  })
  useWorkProtection(
    !!notes ||
      !!transcript ||
      audioWork ||
      summary !== savedSummary ||
      saving ||
      transition.pending ||
      transition.checkingOnly,
  )
  useEffect(() => {
    if (existingId)
      window.dispatchEvent(
        new CustomEvent("batagris:consultation-state", {
          detail: {
            id: existingId,
            label: saving
              ? "Guardando resumen…"
              : summary !== savedSummary
                ? "Resumen sin guardar"
                : savedSummary
                  ? "Resumen guardado"
                  : "En curso",
          },
        }),
      )
  }, [existingId, summary, savedSummary, saving])
  if (!existingId) return <PatientSelection />
  const busy = saving || transition.pending
  function changeMode(next: "audio" | "manual") {
    if (mode === next) return
    // Text is preserved. Only unmounting a recorder can destroy material.
    if (
      mode === "audio" &&
      audioWork &&
      !window.confirm("¿Descartar el audio temporal y pasar a escribir? Se conservan el texto y el resumen.")
    )
      return
    setMode(next)
    setCapturing(false)
  }
  function review(assisted: boolean, direct = false) {
    if (capturing) return
    if (direct) {
      if (
        summary &&
        summary !== notes &&
        !window.confirm("¿Reemplazar el resumen por la síntesis que escribiste?")
      )
        return
      setSummary(notes)
    }
    if (assisted) {
      setTranscript(mode === "manual" ? notes : transcript)
      setGeneration((n) => n + 1)
    }
    setStage("review")
  }
  async function confirm(analyze: boolean) {
    if (lock.current || conflict) return
    lock.current = true
    setSaving(true)
    setError("")
    let persisted = false
    try {
      setStatus("Guardando resumen…")
      const text = summary.trim()
      let current = await readConsultation(existingId!)
      if (current.status === "ai_generated" || current.status === "validated") {
        if (current.clinical_summary === text) {
          router.refresh()
          return
        }
        throw Error("La consulta ya fue analizada en otra pestaña. Tu texto se conserva aquí.")
      }
      if (current.clinical_summary !== text) {
        if (current.summary_confirmed_at !== version) {
          setConflict(true)
          throw Error(
            "El resumen cambió en otra pestaña. Conservamos tu texto; compará la versión guardada antes de continuar.",
          )
        }
        try {
          const r = await fetch(`/api/consultations/${existingId}/summary`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clinicalSummary: text,
              expectedSummaryAt: version,
              inputMode,
              recordingDurationSeconds: duration,
            }),
            signal: AbortSignal.timeout(20000),
          })
          if (!r.ok) throw Error("No se pudo guardar el resumen. Tu texto sigue aquí.")
        } catch (e) {
          current = await readConsultation(existingId!)
          if (current.clinical_summary !== text || current.status === "draft") throw e
        }
        current = await readConsultation(existingId!)
        if (current.clinical_summary !== text) throw Error("No se pudo comprobar el resumen guardado.")
      }
      persisted = true
      setSavedSummary(text)
      setSummary(text)
      setVersion(current.summary_confirmed_at)
      // Discard all ephemeral material as soon as summary persistence is confirmed.
      setTranscript("")
      setNotes("")
      setAudioWork(false)
      setAudioEpoch((n) => n + 1)
      let contextId: string | undefined
      if (contextEnabled) {
        setStatus("Preparando y comprobando antecedentes…")
        if (!context.current)
          throw Error("No se pudo preparar el contexto. Reintentá sin cerrar esta pestaña.")
        contextId = await context.current.prepare(text, current.summary_confirmed_at)
      }
      if (!analyze) {
        setStatus("Resumen y selección guardados. Podés continuar después.")
        return
      }
      setStatus("Generando análisis…")
      await transition.run("/api/clinical-analysis", "POST", {
        consultationId: existingId,
        ...(contextId ? { contextId } : {}),
      })
      setStatus("Resumen guardado")
    } catch (e) {
      setError(
        `${persisted ? "Resumen guardado. " : ""}${e instanceof Error ? e.message : "No se pudo completar la operación."}`,
      )
      setStatus(persisted ? "Resumen guardado" : "Resumen sin guardar")
    } finally {
      lock.current = false
      setSaving(false)
    }
  }
  return (
    <div className="space-y-5">
      <ConsultationProgress current={stage === "record" ? 0 : 1} />
      <div className="rounded-xl border bg-white p-4 sm:p-5">
        <div hidden={stage !== "record"} className="space-y-4">
          <h2 className="text-2xl font-bold">Registro de la consulta</h2>
          <div
            className="grid grid-cols-2 rounded-lg bg-muted/60 p-1"
            role="group"
            aria-label="Modalidad de registro"
          >
            <Button
              variant={mode === "audio" ? "secondary" : "ghost"}
              aria-pressed={mode === "audio"}
              onClick={() => changeMode("audio")}
            >
              <Mic className="mr-2 size-4" />
              Grabar conversación
            </Button>
            <Button
              variant={mode === "manual" ? "secondary" : "ghost"}
              aria-pressed={mode === "manual"}
              onClick={() => changeMode("manual")}
            >
              <FileText className="mr-2 size-4" />
              Escribir notas
            </Button>
          </div>
          {mode === "audio" ? (
            <>
              <label className="flex items-start gap-3 rounded-lg bg-accent/50 p-4">
                <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} />
                <span>
                  Confirmo el consentimiento para grabar y transcribir.
                  <span className="block text-sm text-muted-foreground">El audio no se almacena.</span>
                </span>
              </label>
              <VoiceRecorder
                key={audioEpoch}
                disabled={!consent || stage !== "record"}
                onWorkChange={setAudioWork}
                onCaptureChange={setCapturing}
                onTranscription={(text, meta) => {
                  setTranscript(text)
                  setInputMode("audio")
                  setDuration(meta?.durationSeconds ?? 0)
                }}
              />
              <div className="rounded-lg border p-3">
                <h3 className="font-semibold">Transcripción</h3>
                <p className="max-h-64 overflow-y-auto overscroll-contain whitespace-pre-wrap break-words text-sm">
                  {transcript || "La transcripción aparecerá al terminar y procesar la grabación."}
                </p>
              </div>
            </>
          ) : (
            <>
              <label htmlFor="consultation-notes" className="block font-semibold">
                Notas de la consulta
              </label>
              <p className="text-sm text-muted-foreground">
                Registrá motivo, síntomas, evolución y hallazgos. Si ya escribiste una síntesis clínica, podés
                revisarla directamente.
              </p>
              <Textarea
                id="consultation-notes"
                rows={14}
                maxLength={200000}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value)
                  setInputMode("manual")
                }}
                placeholder="Escribí las notas o tu síntesis clínica…"
              />
              <Button variant="outline" disabled={!notes.trim()} onClick={() => review(false, true)}>
                Revisar como resumen escrito por mí
              </Button>
            </>
          )}
          <p className="text-sm text-muted-foreground">
            Audio, notas y transcripción temporales. Se pierden al salir o recargar y se descartan al guardar
            el resumen.
          </p>
          <footer className="consultation-actions">
            <span className="mr-auto text-sm text-muted-foreground">
              {savedSummary ? "Resumen guardado" : "Material temporal · Aún sin resumen guardado"}
            </span>
            <Button variant="outline" disabled={capturing} onClick={() => review(false)}>
              Redactar resumen manualmente
            </Button>
            <Button
              disabled={capturing || !(mode === "manual" ? notes.trim() : transcript.trim())}
              onClick={() => review(true)}
            >
              <Sparkles className="mr-2 size-4" />
              Preparar resumen con IA
            </Button>
          </footer>
        </div>
        <div hidden={stage !== "review"}>
          <ClinicalSummaryReview
            transcript={transcript}
            summary={summary}
            onChange={(text) => {
              setSummary(text)
              setStatus("")
            }}
            onConfirm={confirm}
            onBack={() => setStage("record")}
            generateRequest={generation}
            saved={!!savedSummary && summary === savedSummary}
            busy={busy || conflict}
            status={
              status ||
              (count
                ? `Se usará este resumen y ${count} consultas anteriores.`
                : "Se usará solo esta consulta.")
            }
            error={
              error ||
              (transition.error
                ? `Resumen guardado. No se pudo generar el análisis. ${transition.error}`
                : null)
            }
            checkingOnly={transition.checkingOnly}
          >
            {contextEnabled ? (
              <ClinicalContextSelector
                ref={context}
                id={existingId}
                summary={summary}
                patientName={patientName}
                disabled={busy || conflict}
                onCount={setCount}
              />
            ) : (
              <p className="rounded-lg bg-blue-50 p-3 text-sm">
                Solo esta consulta. La incorporación de antecedentes no está habilitada en este entorno.
              </p>
            )}
          </ClinicalSummaryReview>
          {conflict && (
            <Button
              variant="outline"
              onClick={async () => {
                const current = await readConsultation(existingId)
                if (
                  window.confirm(
                    `Resumen guardado:\n\n${current.clinical_summary || "Sin resumen"}\n\n¿Conservar tu texto y revisarlo sobre esta versión?`,
                  )
                ) {
                  setVersion(current.summary_confirmed_at)
                  setConflict(false)
                  setError("")
                }
              }}
            >
              Comparar versión guardada
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
