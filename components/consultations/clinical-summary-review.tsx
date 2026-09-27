"use client"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useWorkProtection } from "./work-protection"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Sparkles, Undo2, FileText, X } from "lucide-react"

export function ClinicalSummaryReview({
  transcript,
  summary,
  onChange,
  onConfirm,
  onBack,
  generateRequest = 0,
  saved = false,
  busy = false,
  status,
  error,
  checkingOnly,
  children,
}: {
  transcript: string
  summary: string
  onChange: (text: string) => void
  onConfirm: (analyze: boolean) => Promise<void>
  onBack?: () => void
  generateRequest?: number
  saved?: boolean
  busy?: boolean
  status?: string
  error?: string | null
  checkingOnly?: boolean
  children?: ReactNode
}) {
  const current = useRef(summary)
  const revision = useRef(0)
  const generating = useRef(false)
  const handled = useRef(0)
  const [candidate, setCandidate] = useState<string | null>(null)
  const [undo, setUndo] = useState<string | null>(null)
  const [aiDraft, setAiDraft] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationError, setGenerationError] = useState("")
  const [showTranscript, setShowTranscript] = useState(false)
  useWorkProtection(isGenerating || !!candidate)
  useEffect(() => {
    current.current = summary
  }, [summary])
  async function generate() {
    if (generating.current || busy || !transcript) return
    generating.current = true
    setIsGenerating(true)
    setGenerationError("")
    const before = current.current,
      version = revision.current
    try {
      const r = await fetch("/api/clinical-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript }),
        signal: AbortSignal.timeout(90000),
      })
      const d = await r.json()
      if (!r.ok) throw Error(d.error || "No se pudo preparar el resumen. Conservamos tu texto.")
      if (typeof d.clinicalSummary !== "string" || !d.clinicalSummary.trim())
        throw Error("La propuesta llegó vacía. Tu resumen no cambió.")
      if (!before.trim() && revision.current === version && !current.current.trim()) {
        onChange(d.clinicalSummary)
        current.current = d.clinicalSummary
        setAiDraft(true)
      } else setCandidate(d.clinicalSummary)
    } catch (e) {
      setGenerationError(e instanceof Error ? e.message : "No se pudo preparar el resumen.")
    } finally {
      generating.current = false
      setIsGenerating(false)
    }
  }
  useEffect(() => {
    if (generateRequest > handled.current) {
      handled.current = generateRequest
      void generate()
    }
  }, [generateRequest]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="space-y-4" aria-labelledby="summary-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="summary-heading" className="text-2xl font-bold">
            Revisar resumen
          </h2>
          <p className="text-muted-foreground">Revisá la síntesis antes de guardarla.</p>
        </div>
        <span
          role="status"
          className={`rounded-full px-3 py-1 text-sm ${saved ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}
        >
          {busy
            ? status
            : saved
              ? "Resumen guardado"
              : aiDraft
                ? "Borrador generado por IA · Sin guardar"
                : "Resumen sin guardar"}
        </span>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy || isGenerating || !transcript} onClick={generate}>
          <Sparkles className="mr-2 size-4" />
          {isGenerating ? "Preparando propuesta…" : "Nueva propuesta"}
        </Button>
        {undo !== null && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              onChange(undo)
              current.current = undo
              revision.current++
              setUndo(null)
              setAiDraft(false)
            }}
          >
            <Undo2 className="mr-2 size-4" />
            Deshacer sustitución
          </Button>
        )}
        <Button
          variant="outline"
          disabled={!transcript}
          aria-expanded={showTranscript && !!transcript}
          onClick={() => setShowTranscript(!showTranscript)}
        >
          <FileText className="mr-2 size-4" />
          {showTranscript && transcript ? "Ocultar transcripción" : "Ver transcripción"}
        </Button>
      </div>
      {candidate !== null && (
        <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
          <h3 className="font-semibold">Propuesta para comparar · Tu resumen se conservó</h3>
          <p className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words">{candidate}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    "¿Reemplazar el resumen del editor por esta propuesta? Podés deshacer la sustitución durante esta sesión.",
                  )
                )
                  return
                setUndo(summary)
                onChange(candidate)
                current.current = candidate
                revision.current++
                setCandidate(null)
                setAiDraft(true)
              }}
            >
              Reemplazar contenido
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setCandidate(null)}>
              Descartar propuesta
            </Button>
          </div>
        </div>
      )}
      <div className={showTranscript && transcript ? "summary-comparison" : ""}>
        <div className="min-w-0 space-y-2">
          <label htmlFor="clinical-summary" className="font-semibold">
            Resumen clínico
          </label>
          <Textarea
            id="clinical-summary"
            className="min-h-[340px] bg-white text-base leading-7"
            value={summary}
            onChange={(e) => {
              current.current = e.target.value
              revision.current++
              setAiDraft(false)
              onChange(e.target.value)
            }}
            rows={13}
            maxLength={20000}
            disabled={busy}
            placeholder={
              "Motivo:\n\nEvolución:\n\nSíntomas y hallazgos:\n\nAntecedentes mencionados:\n\nOtra información relevante:"
            }
          />
          <p className="text-xs text-muted-foreground">
            Incluí solo información disponible. No mencionado no significa negado. Mínimo 20 caracteres.
          </p>
        </div>
        {showTranscript && transcript && (
          <aside className="min-w-0 rounded-lg border bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Transcripción · Temporal</h3>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Cerrar transcripción"
                onClick={() => setShowTranscript(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
            <p className="max-h-[440px] overflow-y-auto overscroll-contain whitespace-pre-wrap break-words text-sm leading-6">
              {transcript}
            </p>
            <p className="mt-4 text-xs text-muted-foreground">
              No se incorpora literalmente a la historia. Se descarta al guardar el resumen.
            </p>
          </aside>
        )}
      </div>
      {children}
      {(error || generationError) && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-red-50 p-3 text-sm text-destructive"
        >
          {error || generationError}
        </p>
      )}
      <footer className="consultation-actions">
        <p role="status" className="mr-auto text-sm text-muted-foreground">
          {status || (saved ? "Resumen guardado" : "Cambios sin guardar")}
        </p>
        {onBack && (
          <Button variant="ghost" disabled={busy || isGenerating} onClick={onBack}>
            Volver a registrar
          </Button>
        )}
        <Button
          variant="outline"
          disabled={busy || isGenerating || summary.trim().length < 20}
          onClick={() => onConfirm(false)}
        >
          Guardar resumen y continuar después
        </Button>
        <Button disabled={busy || isGenerating || summary.trim().length < 20} onClick={() => onConfirm(true)}>
          {busy
            ? status || "Comprobando…"
            : checkingOnly
              ? "Comprobar estado del análisis"
              : saved
                ? "Reintentar análisis"
                : "Guardar resumen y generar análisis"}
        </Button>
      </footer>
    </section>
  )
}
