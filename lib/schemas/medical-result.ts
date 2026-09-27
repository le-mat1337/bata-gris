import { z } from "zod"
import { carePlanSchema, carePlanText } from "./care-plan"

const text = z.string().max(20000)
export const medicalFieldSchema = z.discriminatedUnion("estado", [
  z.object({ estado: z.literal("informado"), valor: text.min(1) }).strict(),
  z.object({ estado: z.literal("negado_explicitamente") }).strict(),
  z.object({ estado: z.literal("no_informado") }).strict(),
])
export const terminologySchema = z
  .object({
    sistema: z.enum(["CIE-11-MMS", "CIE-10"]),
    codigo: z.string().min(1).max(200),
    descripcion: z.string().max(1000),
    version: z.string().min(1).max(100),
    entidad: z.string().max(500).nullable(),
    estado: z.enum(["verificado", "no_verificado", "invalido"]),
  })
  .strict()
export const medicalResultSchema = z
  .object({
    carePlan: carePlanSchema.optional(),
    motivo: medicalFieldSchema,
    antecedentes: medicalFieldSchema,
    hallazgos: medicalFieldSchema,
    triage: z.discriminatedUnion("origen", [
      z.object({ origen: z.literal("sin_clasificacion"), fundamento: text.min(1) }).strict(),
      z
        .object({
          origen: z.enum(["medico", "ia_aceptada"]),
          nivel: z.enum(["bajo", "moderado", "alto", "emergencia"]),
          fundamento: text.min(1),
        })
        .strict(),
    ]),
    diagnosticos: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            descripcion: z.string().min(1).max(2000),
            estado: z.enum(["provisional", "confirmado", "descartado"]),
            codificacion: terminologySchema.nullable(),
          })
          .strict(),
      )
      .max(100),
    indicaciones: medicalFieldSchema,
    pautasAlarma: medicalFieldSchema,
    seguimiento: medicalFieldSchema,
    observaciones: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            referenciaConsulta: z.string().uuid().nullable(),
            referenciaObservacion: z.string().uuid().nullable(),
            evolucion: z.enum(["nuevo", "persistente", "resuelto"]),
            texto: z.string().min(1).max(2000),
          })
          .strict(),
      )
      .max(100),
  })
  .strict()
export type MedicalResult = z.infer<typeof medicalResultSchema>
export const emptyMedicalResult = (): MedicalResult => ({
  motivo: { estado: "no_informado" },
  antecedentes: { estado: "no_informado" },
  hallazgos: { estado: "no_informado" },
  triage: { origen: "sin_clasificacion", fundamento: "" },
  diagnosticos: [],
  indicaciones: { estado: "no_informado" },
  pautasAlarma: { estado: "no_informado" },
  seguimiento: { estado: "no_informado" },
  observaciones: [],
})
export function medicalResultText(result: MedicalResult): string {
  const labels = {
    motivo: "Motivo",
    antecedentes: "Antecedentes",
    hallazgos: "Síntomas y hallazgos",
    indicaciones: "Indicaciones médicas",
    pautasAlarma: "Pautas de alarma",
    seguimiento: "Seguimiento",
  }
  return [
    ...Object.entries(labels).map(([key, label]) => {
      const field = result[key as keyof typeof labels]
      return `${label}: ${field.estado === "informado" ? field.valor : field.estado === "negado_explicitamente" ? "Negado explícitamente" : "No informado"}`
    }),
    `Triage final: ${result.triage.origen === "sin_clasificacion" ? "Sin clasificación" : result.triage.nivel} · ${result.triage.origen === "medico" ? "Decisión médica" : result.triage.origen === "ia_aceptada" ? "Propuesta IA aceptada por el médico" : "Sin clasificación"}\n${result.triage.fundamento}`,
    "Diagnósticos médicos:",
    ...result.diagnosticos.map(
      (d) =>
        `${d.descripcion} · ${d.estado}${d.codificacion ? ` · ${d.codificacion.sistema} ${d.codificacion.codigo} (${d.codificacion.version}; ${d.codificacion.estado})` : " · sin código"}`,
    ),
    ...(result.diagnosticos.length ? [] : ["Sin diagnósticos médicos registrados"]),
    ...(result.carePlan ? [carePlanText(result.carePlan)] : []),
    ...result.observaciones.map(
      (o) =>
        `${o.evolucion}: ${o.texto}${o.referenciaConsulta ? ` · referencia ${o.referenciaConsulta}/${o.referenciaObservacion}` : " · declarado en esta consulta"}`,
    ),
  ].join("\n\n")
}
