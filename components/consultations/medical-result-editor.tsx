"use client"
import { LongitudinalEditor } from "./longitudinal-editor"
import { TerminologyEditor } from "./terminology-editor"
import type { MedicalResult } from "@/lib/schemas/medical-result"
import type { SectionKey } from "@/lib/schemas/clinical-validation"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

export function MedicalResultEditor({
  consultationId,
  value,
  onChange,
  analysis,
  acceptedTriage,
  disabled,
  group,
  section,
}: {
  consultationId: string
  value: MedicalResult
  onChange: (value: MedicalResult) => void
  analysis: ClinicalAnalysis
  acceptedTriage: boolean
  group?: "summary" | "evaluation" | "conduct" | "followup"
  section?: SectionKey
  disabled: boolean
}) {
  const fields = {
    motivo: "Motivo",
    antecedentes: "Antecedentes",
    hallazgos: "Síntomas y hallazgos",
    indicaciones: "Indicaciones médicas",
    pautasAlarma: "Pautas de alarma",
    seguimiento: "Seguimiento",
  } as const
  return (
    <fieldset disabled={disabled} className="space-y-4 rounded-xl border bg-white p-4">
      <legend className="font-semibold">Mi evaluación</legend>
      {(!section || section === "diagnosticosDiferenciales") && (!group || group === "evaluation") && (
        <p className="text-sm text-muted-foreground">
          Aceptar un diferencial no registra un diagnóstico médico.
        </p>
      )}
      {Object.entries(fields)
        .filter(([key]) =>
          section
            ? (section === "datosClinicosEstructurados" &&
                ["motivo", "antecedentes", "hallazgos"].includes(key)) ||
              (section === "sugerenciasMedicas" && key === "indicaciones") ||
              (section === "pautasAlarma" && key === "pautasAlarma")
            : !group ||
              (group === "summary" && ["motivo", "antecedentes", "hallazgos"].includes(key)) ||
              (group === "conduct" && ["indicaciones", "pautasAlarma"].includes(key)) ||
              (group === "followup" && key === "seguimiento" && !value.carePlan),
        )
        .map(([rawKey, label]) => {
          const key = rawKey as keyof typeof fields,
            field = value[key]
          return (
            <div key={key} className="space-y-2">
              <label htmlFor={`result-${key}`}>{label}</label>
              <select
                aria-label={`Estado de ${label}`}
                className="block w-full rounded border p-2"
                value={field.estado}
                onChange={(e) => {
                  if (
                    field.estado === "informado" &&
                    field.valor.trim() &&
                    !window.confirm("Cambiar el estado eliminará el texto de este campo. ¿Continuar?")
                  )
                    return
                  onChange({
                    ...value,
                    [key]:
                      e.target.value === "informado"
                        ? { estado: "informado", valor: "" }
                        : { estado: e.target.value },
                  })
                }}
              >
                <option value="no_informado">No informado</option>
                <option value="negado_explicitamente">Negado explícitamente</option>
                <option value="informado">Informado</option>
              </select>
              {field.estado === "informado" && (
                <Textarea
                  id={`result-${key}`}
                  maxLength={20000}
                  value={field.valor}
                  onChange={(e) =>
                    onChange({ ...value, [key]: { estado: "informado", valor: e.target.value } })
                  }
                />
              )}
            </div>
          )
        })}
      {(!section || section === "triage") && (!group || group === "evaluation") && (
        <>
          <label className="block">
            Clasificación final
            <select
              className="block w-full rounded border p-2"
              value={value.triage.origen === "sin_clasificacion" ? "" : value.triage.nivel}
              onChange={(e) =>
                onChange({
                  ...value,
                  triage: e.target.value
                    ? {
                        origen: "medico",
                        nivel: e.target.value as "bajo",
                        fundamento: value.triage.fundamento,
                      }
                    : { origen: "sin_clasificacion", fundamento: value.triage.fundamento },
                })
              }
            >
              <option value="">Sin clasificación final</option>
              {["bajo", "moderado", "alto", "emergencia"].map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={!acceptedTriage}
            onClick={() =>
              onChange({
                ...value,
                triage: {
                  origen: "ia_aceptada",
                  nivel: analysis.analysis.triage.nivel,
                  fundamento: analysis.analysis.triage.fundamento,
                },
              })
            }
          >
            Conservar triage IA aceptado
          </Button>
          <p className="text-sm text-muted-foreground">
            {value.triage.origen === "medico"
              ? "Decisión médica"
              : value.triage.origen === "ia_aceptada"
                ? "Propuesta de IA aceptada por el médico"
                : "Sin clasificación final"}
          </p>
          <label className="block">
            Fundamento del triage o de su ausencia
            <Textarea
              maxLength={20000}
              value={value.triage.fundamento}
              onChange={(e) =>
                onChange({ ...value, triage: { ...value.triage, fundamento: e.target.value } })
              }
            />
          </label>
        </>
      )}
      {(!section || section === "diagnosticosDiferenciales") && (!group || group === "evaluation") && (
        <>
          <h3 className="font-medium">Diagnósticos médicos</h3>
          {!value.diagnosticos.length && <p>Sin diagnósticos médicos registrados.</p>}
          {value.diagnosticos.map((diagnosis, index) => (
            <div key={diagnosis.id} className="space-y-2 rounded border p-3">
              <label>
                Diagnóstico {index + 1}
                <Textarea
                  aria-label={`Diagnóstico ${index + 1}`}
                  maxLength={2000}
                  value={diagnosis.descripcion}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      diagnosticos: value.diagnosticos.map((d) =>
                        d.id === diagnosis.id ? { ...d, descripcion: e.target.value } : d,
                      ),
                    })
                  }
                />
              </label>
              <select
                aria-label={`Estado del diagnóstico ${index + 1}`}
                className="w-full rounded border p-2"
                value={diagnosis.estado}
                onChange={(e) =>
                  onChange({
                    ...value,
                    diagnosticos: value.diagnosticos.map((d) =>
                      d.id === diagnosis.id ? { ...d, estado: e.target.value as "provisional" } : d,
                    ),
                  })
                }
              >
                <option value="provisional">Provisional</option>
                <option value="confirmado">Confirmado</option>
                <option value="descartado">Descartado</option>
              </select>
              <details className="rounded-lg border p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  {diagnosis.codificacion
                    ? `Código: ${diagnosis.codificacion.codigo}`
                    : "Agregar código diagnóstico (opcional)"}
                </summary>
                <TerminologyEditor
                  value={diagnosis.codificacion}
                  onChange={(codificacion) =>
                    onChange({
                      ...value,
                      diagnosticos: value.diagnosticos.map((d) =>
                        d.id === diagnosis.id ? { ...d, codificacion } : d,
                      ),
                    })
                  }
                />
              </details>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...value,
                    diagnosticos: value.diagnosticos.filter((d) => d.id !== diagnosis.id),
                  })
                }
              >
                Quitar diagnóstico {index + 1}
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            disabled={value.diagnosticos.length >= 100}
            onClick={() =>
              onChange({
                ...value,
                diagnosticos: [
                  ...value.diagnosticos,
                  { id: crypto.randomUUID(), descripcion: "", estado: "provisional", codificacion: null },
                ],
              })
            }
          >
            Agregar diagnóstico médico
          </Button>
        </>
      )}
      {(!section || section === "datosClinicosEstructurados") && (!group || group === "summary") && (
        <LongitudinalEditor
          id={consultationId}
          value={value.observaciones}
          onChange={(observaciones) => onChange({ ...value, observaciones })}
        />
      )}
    </fieldset>
  )
}
