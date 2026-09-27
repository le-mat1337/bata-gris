import { z } from "zod"
import { campoClinicoSchema } from "./clinical-analysis"

const text = z.string().max(2000)
const strings = z.array(text).max(100)
export const guidedItemSchema = z
  .object({
    id: z.string().min(1).max(80),
    source: z.number().int().min(0).nullable(),
    text,
    decision: z.enum(["keep", "exclude", "pending", "answered", "clarified", "not_applicable"]),
    reason: text,
  })
  .strict()
const items = z.array(guidedItemSchema).max(100)
export const guidedDataSchema = z
  .object({
    motivoConsulta: campoClinicoSchema(text),
    sintomas: campoClinicoSchema(strings),
    alergias: campoClinicoSchema(strings),
    medicacionActual: campoClinicoSchema(strings),
    antecedentesPersonales: campoClinicoSchema(strings),
    antecedentesFamiliares: campoClinicoSchema(strings),
    antecedentesQuirurgicos: campoClinicoSchema(strings),
    habitosToxicos: campoClinicoSchema(strings),
    signosVitales: campoClinicoSchema(
      z
        .object({
          temperatura: text.optional(),
          frecuenciaCardiaca: text.optional(),
          presionArterial: text.optional(),
          saturacionOxigeno: text.optional(),
        })
        .strict(),
    ),
    datosContextuales: z
      .object({
        edadMencionada: text.nullable(),
        generoMencionado: text.nullable(),
        embarazoMencionado: z.enum(["informado", "negado_explicitamente", "no_informado"]),
      })
      .strict(),
  })
  .strict()
export const guidedReviewSchema = z.discriminatedUnion("sectionKey", [
  z
    .object({
      sectionKey: z.literal("resumenClinico"),
      text: z.string().max(20000),
      fragment: z
        .object({ start: z.number().int().min(0), end: z.number().int().min(0), replacement: text })
        .strict()
        .optional(),
    })
    .strict(),
  z.object({ sectionKey: z.literal("datosClinicosEstructurados"), data: guidedDataSchema }).strict(),
  z
    .object({
      sectionKey: z.literal("triage"),
      level: z.enum(["bajo", "moderado", "alto", "emergencia"]),
      fundamento: text,
      alerts: items,
    })
    .strict(),
  z
    .object({
      sectionKey: z.literal("diagnosticosDiferenciales"),
      items: z
        .array(
          guidedItemSchema
            .extend({
              probability: z.enum(["", "baja", "media", "alta"]),
              fundamento: text,
              favor: strings,
              contra: strings,
            })
            .strict(),
        )
        .max(100),
    })
    .strict(),
  z.object({ sectionKey: z.literal("sugerenciasMedicas"), items }).strict(),
  z.object({ sectionKey: z.literal("pautasAlarma"), items }).strict(),
  z.object({ sectionKey: z.literal("preguntasFaltantes"), items }).strict(),
  z.object({ sectionKey: z.literal("limitaciones"), items }).strict(),
  z.object({ sectionKey: z.literal("disclaimer"), observation: text }).strict(),
])
export type GuidedReview = z.infer<typeof guidedReviewSchema>
export type GuidedItem = z.infer<typeof guidedItemSchema>
