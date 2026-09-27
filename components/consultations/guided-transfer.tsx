"use client"
import { useRef, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import type { SectionKey } from "@/lib/schemas/clinical-validation"
import type { SectionReviewState } from "@/lib/consultations/review"
import { isResolved } from "@/lib/consultations/review"
import { initialGuided, fieldText } from "@/lib/consultations/guided-review"
import type { MedicalResult } from "@/lib/schemas/medical-result"
import { FIELD_LABELS } from "@/lib/consultations/section-text"

type MedicalField = MedicalResult["motivo"]
type Destination = "motivo" | "antecedentes" | "hallazgos" | "indicaciones" | "pautasAlarma"
export function GuidedTransfer({
  sectionKey,
  analysis,
  state,
  value,
  onChange,
  disabled,
}: {
  sectionKey: SectionKey
  analysis: ClinicalAnalysis
  state: SectionReviewState
  value: MedicalResult
  onChange: (v: MedicalResult) => void
  disabled: boolean
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false),
    [selection, setSelection] = useState<string[]>([]),
    [mode, setMode] = useState("append"),
    [diagnosisState, setDiagnosisState] = useState<"" | "provisional" | "confirmado" | "descartado">(""),
    [message, setMessage] = useState("")
  const g = state.guided ?? initialGuided(sectionKey, analysis)
  if (!isResolved(state) || state.action === "rejected" || (state.action === "edited" && !state.guided))
    return null
  const options: { id: string; label: string; text: string; field?: MedicalField }[] = []
  if (g.sectionKey === "datosClinicosEstructurados") {
    options.push({
      id: "motivo",
      label: "Motivo",
      text: fieldText(g.data.motivoConsulta),
      field: g.data.motivoConsulta,
    })
    for (const [id, keys] of [
      [
        "antecedentes",
        [
          "alergias",
          "medicacionActual",
          "antecedentesPersonales",
          "antecedentesFamiliares",
          "antecedentesQuirurgicos",
          "habitosToxicos",
        ],
      ],
      ["hallazgos", ["sintomas", "signosVitales"]],
    ] as const) {
      const text = keys
        .map((k) => `${k === "signosVitales" ? "Signos vitales" : FIELD_LABELS[k]}: ${fieldText(g.data[k])}`)
        .join("\n")
      options.push({
        id,
        label: id === "antecedentes" ? "Antecedentes mencionados" : "Síntomas y hallazgos",
        text,
        field: keys.every((k) => g.data[k].estado === "no_informado")
          ? { estado: "no_informado" }
          : { estado: "informado", valor: text },
      })
    }
  } else if (g.sectionKey === "diagnosticosDiferenciales")
    options.push(
      ...g.items.filter((r) => r.decision === "keep").map((r) => ({ id: r.id, label: r.text, text: r.text })),
    )
  else if (g.sectionKey === "triage")
    options.push({ id: "triage", label: `Clasificación: ${g.level}`, text: g.fundamento })
  else if (g.sectionKey === "sugerenciasMedicas" || g.sectionKey === "pautasAlarma")
    options.push(
      ...g.items.filter((r) => r.decision === "keep").map((r) => ({ id: r.id, label: r.text, text: r.text })),
    )
  if (!options.length) return null
  const selected = options.filter((o) => selection.includes(o.id))
  const apply = () => {
    const next = structuredClone(value)
    if (g.sectionKey === "diagnosticosDiferenciales") {
      if (!diagnosisState) return
      const additions = selected.filter(
        (o) =>
          !next.diagnosticos.some(
            (d) => d.descripcion.trim().toLocaleLowerCase() === o.text.trim().toLocaleLowerCase(),
          ),
      )
      if (!additions.length) {
        setMessage("Los diagnósticos seleccionados ya están registrados. Revisalos en Mi evaluación.")
        return
      }
      next.diagnosticos.push(
        ...additions.map((o) => ({
          id: crypto.randomUUID(),
          descripcion: o.text,
          estado: diagnosisState,
          codificacion: null,
        })),
      )
    } else if (g.sectionKey === "triage")
      next.triage = {
        origen: state.action === "accepted" ? "ia_aceptada" : "medico",
        nivel: g.level,
        fundamento: g.fundamento,
      }
    else {
      const write = (key: Destination, field: MedicalField) => {
        const current = next[key]
        if (mode === "append" && current.estado === "informado" && field.estado === "informado") {
          const additions = field.valor.split("\n").filter((t) => !current.valor.split("\n").includes(t))
          next[key] = { estado: "informado", valor: [current.valor, ...additions].join("\n") }
        } else if (mode === "append" && current.estado !== "no_informado") {
          setMessage("Para cambiar un estado ya registrado, elegí Reemplazar los campos seleccionados.")
          return false
        } else next[key] = field
        return true
      }
      if (g.sectionKey === "datosClinicosEstructurados") {
        for (const o of selected) if (!write(o.id as Destination, o.field!)) return
      } else if (
        !write(g.sectionKey === "pautasAlarma" ? "pautasAlarma" : "indicaciones", {
          estado: "informado",
          valor: selected.map((o) => o.text).join("\n"),
        })
      )
        return
    }
    onChange(next)
    setOpen(false)
    setMessage("Contenido incorporado por decisión explícita. Revisá el estado de guardado.")
  }
  return (
    <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50 p-3">
      <Button
        ref={trigger}
        variant="outline"
        disabled={disabled}
        onClick={() => {
          setSelection([])
          setDiagnosisState("")
          setMode("append")
          setMessage("")
          setOpen(true)
        }}
      >
        Usar en mi evaluación
      </Button>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto overscroll-contain"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            trigger.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>Usar en mi evaluación</DialogTitle>
            <DialogDescription>
              Seleccioná qué incorporar. Esto registra tu decisión médica sobre el contenido revisado.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {options.map((o) => (
              <label key={o.id} className="flex items-start gap-3 rounded border p-3">
                <input
                  type="checkbox"
                  aria-label={`Incorporar ${o.label}`}
                  checked={selection.includes(o.id)}
                  onChange={(e) =>
                    setSelection((s) => (e.target.checked ? [...s, o.id] : s.filter((id) => id !== o.id)))
                  }
                />
                <span className="min-w-0 whitespace-pre-wrap text-sm">
                  <strong>{o.label}</strong>
                  <span className="block">{o.text}</span>
                  {g.sectionKey === "datosClinicosEstructurados" && (
                    <span className="mt-2 block text-muted-foreground">
                      Actualmente: {fieldText(value[o.id as Destination])}
                    </span>
                  )}
                </span>
              </label>
            ))}
            {g.sectionKey === "diagnosticosDiferenciales" ? (
              <>
                <p className="text-sm">
                  Aceptar un diferencial no registra un diagnóstico. Elegí el estado médico para incorporarlo;
                  los códigos sugeridos no se copian como verificados.
                </p>
                <label>
                  Estado del diagnóstico a registrar
                  <select
                    className="block min-h-11 w-full rounded border p-2"
                    aria-label="Estado del diagnóstico a registrar"
                    value={diagnosisState}
                    onChange={(e) => setDiagnosisState(e.target.value as typeof diagnosisState)}
                  >
                    <option value="">Elegí un estado</option>
                    <option value="provisional">Provisional</option>
                    <option value="confirmado">Confirmado</option>
                    <option value="descartado">Descartado</option>
                  </select>
                </label>
                <p className="text-sm">
                  Ya registrados: {value.diagnosticos.map((d) => d.descripcion).join("; ") || "Ninguno"}.
                </p>
              </>
            ) : g.sectionKey === "triage" ? (
              <p className="text-sm">
                Clasificación actual:{" "}
                {value.triage.origen === "sin_clasificacion" ? "Sin clasificación" : value.triage.nivel}. Se
                reemplazará al confirmar.
              </p>
            ) : (
              <>
                <label>
                  Cómo incorporar
                  <select
                    className="block min-h-11 w-full rounded border p-2"
                    aria-label="Cómo incorporar"
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <option value="append">Añadir sin duplicar líneas</option>
                    <option value="replace">Reemplazar los campos seleccionados</option>
                  </select>
                </label>
                {(g.sectionKey === "pautasAlarma" || g.sectionKey === "sugerenciasMedicas") && (
                  <p className="whitespace-pre-wrap text-sm">
                    Contenido actual:{" "}
                    {fieldText(value[g.sectionKey === "pautasAlarma" ? "pautasAlarma" : "indicaciones"])}
                  </p>
                )}
              </>
            )}
            {message && <p role="alert">{message}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              disabled={!selected.length || (g.sectionKey === "diagnosticosDiferenciales" && !diagnosisState)}
              onClick={apply}
            >
              Confirmar incorporación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
