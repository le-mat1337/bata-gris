"use client"

import { useRef, useState } from "react"
import { useWorkProtection } from "./work-protection"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  FileText,
  CheckCircle,
  AlertTriangle,
  ShieldAlert,
  Sparkles,
  Loader2,
  ChevronDown,
} from "lucide-react"

/**
 * Revisión y confirmación del RESUMEN CLÍNICO (Sesión 8 — minimización legal).
 *
 * La transcripción literal llega solo como dato EFÍMERO (estado del cliente) y
 * se muestra de forma secundaria/colapsable, con aviso claro de que NO se
 * guarda. El médico redacta/edita un resumen clínico NO literal (asistido por
 * IA o manual) y lo confirma; recién ahí se persiste (draft → summarized).
 * La transcripción literal nunca se envía al endpoint de persistencia.
 */

/** Mínimo coherente con clinicalSummaryConfirmSchema (lib/schemas/clinical-summary.ts). */
const MIN_SUMMARY = 20

interface ClinicalSummaryReviewProps {
  /** Transcripción efímera (solo para ayudar a redactar; no se persiste). */
  transcript: string
  /** Persiste el resumen clínico confirmado por el médico. */
  onConfirm: (clinicalSummary: string) => Promise<void>
}

export function ClinicalSummaryReview({ transcript, onConfirm }: ClinicalSummaryReviewProps) {
  const proposalButton = useRef<HTMLButtonElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const generating = useRef(false)
  const saving = useRef(false)
  const [candidate, setCandidate] = useState<string | null>(null)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [summary, setSummary] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useWorkProtection(!!summary || !!candidate || isGenerating || isSaving)

  const generateSummary = async () => {
    if (generating.current || saving.current) return
    generating.current = true
    setIsGenerating(true)
    setError(null)
    try {
      const response = await fetch("/api/clinical-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript }),
        cache: "no-store",
        signal: AbortSignal.timeout(90000),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(data?.error ?? "No se pudo generar el resumen clínico")
      }
      if (typeof data?.clinicalSummary !== "string" || !data.clinicalSummary.trim())
        throw new Error("La propuesta llegó vacía. Tu resumen no cambió.")
      setCandidate(data.clinicalSummary)
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar el resumen clínico")
    } finally {
      generating.current = false
      setIsGenerating(false)
    }
  }

  const handleConfirm = async () => {
    if (saving.current || generating.current) return
    saving.current = true
    setIsSaving(true)
    setError(null)
    try {
      await onConfirm(summary.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo confirmar el resumen clínico")
      saving.current = false
      setIsSaving(false)
    }
  }

  const tooShort = summary.trim().length < MIN_SUMMARY

  return (
    <div className="space-y-6">
      <p role="status" className="text-sm text-muted-foreground">
        {isSaving
          ? "Guardando y comprobando el estado…"
          : "Resumen local sin confirmar. Todavía no está guardado ni es una validación final."}
      </p>
      <Alert className="border-amber-300 bg-amber-50">
        <ShieldAlert className="h-4 w-4 text-amber-600" />
        <AlertTitle className="text-amber-900">La transcripción literal no se guarda</AlertTitle>
        <AlertDescription className="text-amber-800">
          La transcripción se muestra solo temporalmente para ayudarte a construir el resumen clínico. No se
          guardará en la historia ni en la base de datos. Lo que se persiste es el{" "}
          <strong>resumen clínico</strong> que confirmes: será el insumo del análisis orientativo.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Resumen clínico a guardar</CardTitle>
          <CardDescription>
            Revise y edite el resumen antes de guardarlo. Debe ser una síntesis clínica útil,{" "}
            <strong>no una transcripción textual</strong> ni citas del paciente. Puede generarlo con
            asistencia de IA desde la transcripción temporal o escribirlo manualmente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={generateSummary}
              disabled={isGenerating || isSaving || !transcript}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generando resumen...
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generar resumen asistido por IA
                </>
              )}
            </Button>
          </div>

          {candidate !== null && (
            <div className="space-y-3 rounded-lg border p-4">
              <p role="status" className="font-medium">
                Propuesta lista. Tu resumen no cambió.
              </p>
              <p className="whitespace-pre-wrap break-words text-sm">{candidate}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  ref={proposalButton}
                  variant="outline"
                  disabled={isSaving}
                  onClick={() => setReplaceOpen(true)}
                >
                  Usar propuesta en el editor
                </Button>
                <Button variant="ghost" disabled={isSaving} onClick={() => setCandidate(null)}>
                  Descartar propuesta
                </Button>
              </div>
            </div>
          )}
          <AlertDialog open={replaceOpen} onOpenChange={setReplaceOpen}>
            <AlertDialogContent
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                ;(proposalButton.current ?? editor.current)?.focus()
              }}
            >
              <AlertDialogHeader>
                <AlertDialogTitle>¿Reemplazar el resumen del editor?</AlertDialogTitle>
                <AlertDialogDescription>
                  La propuesta reemplazará el texto actual, incluidas las ediciones hechas durante la
                  generación. Todavía deberás revisarla y confirmar el guardado.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Conservar mis cambios</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    setSummary(candidate ?? "")
                    setCandidate(null)
                  }}
                >
                  Reemplazar contenido
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <div className="space-y-2">
            <Label htmlFor="clinical-summary">Resumen clínico</Label>
            <Textarea
              ref={editor}
              id="clinical-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={12}
              maxLength={20000}
              disabled={isSaving}
              placeholder="Síntesis clínica de la consulta (motivo, síntomas y evolución, antecedentes/medicación/alergias si se mencionan, datos faltantes relevantes)..."
            />
            <p className="text-xs text-slate-500">
              Mínimo {MIN_SUMMARY} caracteres. El resumen asistido por IA siempre debe revisarse y editarse
              antes de confirmar.
            </p>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end">
            <Button onClick={handleConfirm} disabled={isSaving || isGenerating || tooShort}>
              <CheckCircle className="mr-2 h-4 w-4" />
              {isSaving ? "Guardando..." : "Confirmar resumen clínico"}
            </Button>
          </div>
        </CardContent>
      </Card>
      <Collapsible>
        <Card className="border-slate-200">
          <CardHeader className="pb-3">
            <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 text-left">
              <CardTitle className="flex items-center gap-2 text-base text-slate-600">
                <FileText className="h-4 w-4" />
                Transcripción temporal (no se guarda)
              </CardTitle>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </CollapsibleTrigger>
            <CardDescription>
              Material efímero para apoyar la redacción del resumen. Se descarta al confirmar.
            </CardDescription>
          </CardHeader>
          <CollapsibleContent>
            <CardContent>
              <div className="whitespace-pre-wrap break-words rounded-md border bg-gray-50 p-4 text-sm text-gray-700">
                {transcript || "Sin texto temporal."}
              </div>
            </CardContent>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  )
}
