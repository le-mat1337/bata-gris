import { z } from "zod"

/**
 * Schema del análisis clínico orientativo (Sesión 6).
 *
 * Principios innegociables (docs/AI_GUARDRAILS.md):
 * - Sin prescripción: el shape NO admite fármacos, dosis, frecuencia,
 *   duración ni vía. Lo que el schema no permite, la IA no puede devolver.
 * - Probabilidad SIEMPRE cualitativa (baja/media/alta), nunca numérica.
 * - Cada campo clínico lleva estado explícito: "no_informado" ≠
 *   "negado_explicitamente". La omisión es riesgo, no ausencia.
 * - `limitaciones` nunca vacío; `disclaimer` y `preguntasFaltantes` obligatorios.
 * - `.strict()` en todos los objetos: campos extra ⇒ el output completo se
 *   descarta (nunca se persiste un análisis parcial).
 */

/** Estado explícito de un dato clínico extraído de la transcripción. */
export type CampoClinico<T> =
  | { estado: "informado"; valor: T }
  | { estado: "negado_explicitamente" }
  | { estado: "no_informado" }

/**
 * Constructor del schema de campo clínico con estado explícito.
 * "No soy alérgico a nada" → negado_explicitamente.
 * "No se mencionaron alergias" / "no informa" → no_informado.
 */
export function campoClinicoSchema<T extends z.ZodTypeAny>(valor: T) {
  return z.discriminatedUnion("estado", [
    z.object({ estado: z.literal("informado"), valor }).strict(),
    z.object({ estado: z.literal("negado_explicitamente") }).strict(),
    z.object({ estado: z.literal("no_informado") }).strict(),
  ])
}

const signosVitalesSchema = z
  .object({
    temperatura: z.string().optional(),
    frecuenciaCardiaca: z.string().optional(),
    presionArterial: z.string().optional(),
    saturacionOxigeno: z.string().optional(),
  })
  .strict()

export const structuredClinicalDataSchema = z
  .object({
    motivoConsulta: campoClinicoSchema(z.string().min(1)),
    sintomas: campoClinicoSchema(z.array(z.string().min(1))),
    alergias: campoClinicoSchema(z.array(z.string().min(1))),
    medicacionActual: campoClinicoSchema(z.array(z.string().min(1))),
    antecedentesPersonales: campoClinicoSchema(z.array(z.string().min(1))),
    antecedentesFamiliares: campoClinicoSchema(z.array(z.string().min(1))),
    antecedentesQuirurgicos: campoClinicoSchema(z.array(z.string().min(1))),
    habitosToxicos: campoClinicoSchema(z.array(z.string().min(1))),
    signosVitales: campoClinicoSchema(signosVitalesSchema),
    datosContextuales: z
      .object({
        edadMencionada: z.string().nullable(),
        generoMencionado: z.string().nullable(),
        embarazoMencionado: z.enum(["informado", "negado_explicitamente", "no_informado"]),
      })
      .strict(),
  })
  .strict()

export const clinicalAnalysisOutputSchema = z
  .object({
    resumenClinico: z.string().min(1),

    triage: z
      .object({
        nivel: z.enum(["bajo", "moderado", "alto", "emergencia"]),
        scoreNumerico: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
        fundamento: z.string().min(1),
        redFlags: z.array(z.string()),
        esOrientativo: z.literal(true),
      })
      .strict(),

    diagnosticosDiferenciales: z.array(
      z
        .object({
          nombre: z.string().min(1),
          // Sin validar contra catálogo en el MVP: la UI lo muestra "a verificar".
          cie10: z.string().optional(),
          probabilidad: z.enum(["baja", "media", "alta"]),
          fundamento: z.string().min(1),
          evidenciaAFavor: z.array(z.string()),
          evidenciaEnContra: z.array(z.string()),
        })
        .strict(),
    ),

    pautasAlarma: z.array(z.string()),
    preguntasFaltantes: z.array(z.string()),
    // Estudios/conductas "a considerar según criterio médico"; nunca fármacos.
    sugerenciasMedicas: z.array(z.string()),
    limitaciones: z.array(z.string()).min(1),

    disclaimer: z.string().min(1),
  })
  .strict()

/**
 * Lo que devuelve el modelo vía generateObject (sin metadata: la metadata
 * la agrega el servidor, no se le pide al modelo que la "adivine").
 */
export const clinicalAnalysisGenerationSchema = z
  .object({
    structuredData: structuredClinicalDataSchema,
    analysis: clinicalAnalysisOutputSchema,
  })
  .strict()

/** Objeto completo que se persiste en consultations.ai_output. */
const legacyClinicalAnalysisSchema = z
  .object({
    structuredData: structuredClinicalDataSchema,
    analysis: clinicalAnalysisOutputSchema,
    metadata: z
      .object({
        // v1 (transcripción) y v2 (resumen clínico, Sesión 8) conviven: las
        // filas legacy con análisis v1 siguen siendo válidas y renderizables.
        promptVersion: z.enum(["clinical-analysis.v1", "clinical-analysis.v2"]),
        modelUsed: z.string().min(1),
      })
      .strict(),
  })
  .strict()

const longitudinalSourceSchema = z.object({ consulta: z.string().uuid(), fecha: z.string().min(1), texto: z.string().min(1) }).strict()
export const clinicalAnalysisSchema = z.union([legacyClinicalAnalysisSchema, legacyClinicalAnalysisSchema.extend({
  metadata: z.object({ promptVersion: z.literal("clinical-analysis.v3"), modelUsed: z.string().min(1) }).strict(),
  longitudinalContext: z.object({ snapshotId: z.string().uuid(), antecedentesConfirmados: z.array(longitudinalSourceSchema).max(10), historicosInciertos: z.array(longitudinalSourceSchema).max(10) }).strict(),
}).strict()])

export type StructuredClinicalData = z.infer<typeof structuredClinicalDataSchema>
export type ClinicalAnalysisOutput = z.infer<typeof clinicalAnalysisOutputSchema>
export type ClinicalAnalysisGeneration = z.infer<typeof clinicalAnalysisGenerationSchema>
export type ClinicalAnalysis = z.infer<typeof clinicalAnalysisSchema>
export type TriageLevel = ClinicalAnalysisOutput["triage"]["nivel"]
export type ProbabilidadCualitativa = ClinicalAnalysisOutput["diagnosticosDiferenciales"][number]["probabilidad"]
