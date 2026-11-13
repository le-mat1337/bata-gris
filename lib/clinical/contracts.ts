import { z } from "zod"
// Los mensajes propios de zod son claves de messages/* (ADR-042): se traducen donde se muestran.
const uuid = z.string().uuid()
const text = z.string().trim().min(1).max(20000)
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
  }, "consultations.validation.invalidDate")
export const contextRequestSchema = z
  .object({
    operationId: uuid,
    expectedContextId: uuid.nullable(),
    expectedSummaryAt: z.string().datetime({offset:true}).nullable(),
    preparedSummary: text,
    references: z
      .array(
        z
          .object({
            consultationId: uuid,
            signedAt: z.string().datetime({ offset: true }),
            redactions: z.array(z.string().min(1).max(2000)).max(30),
          })
          .strict(),
      )
      .max(10),
  })
  .strict()
export const historySourceSchema = z.object({
  consultationId: uuid,
  signedAt: z.string(),
  date: z.string(),
  kind: z.enum(["structured", "uncertain"]),
  text: z.string(),
  observations: z.array(z.object({ id: uuid, texto: z.string() })),
})
export type HistorySource = z.infer<typeof historySourceSchema>
export const contextSnapshotSchema = z.object({
  id: uuid,
  consultation_id: uuid,
  doctor_id: uuid,
  patient_id: uuid.nullable(),
  created_at: z.string(),
  original_summary: z.string(),
  prepared_summary: z.string(),
  sources: z.array(historySourceSchema.extend({ preparedText: z.string(), redactions: z.array(z.string()) })),
})
export type ContextSnapshot = z.infer<typeof contextSnapshotSchema>
export const episodeRequestSchema = z.discriminatedUnion("action", [
  z
    .object({ action: z.literal("create"), operationId: uuid, procedure: text, date: dateSchema.nullable() })
    .strict(),
  z
    .object({
      action: z.literal("status"),
      operationId: uuid,
      episodeId: uuid,
      version: z.number().int().positive(),
      status: z.enum(["abierto", "cerrado"]),
    })
    .strict(),
  z.object({ action: z.literal("link"), operationId: uuid, episodeId: uuid, linked: z.boolean() }).strict(),
])
export const closureSchema = z
  .object({
    operationId: uuid,
    expectedVersion: z.number().int().nonnegative(),
    indications: text,
    alarms: text,
    followUp: text,
    documents: z
      .array(z.enum(["indicaciones", "alarmas", "seguimiento"]))
      .min(1)
      .max(3)
      .refine((a) => new Set(a).size === a.length),
  })
  .strict()
export type ClosureInput = z.infer<typeof closureSchema>
export const appointmentSchema = z
  .object({
    operationId: uuid,
    id: uuid,
    version: z.number().int().nonnegative(),
    date: dateSchema,
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    zone: z
      .string()
      .max(100)
      .refine((s) => {
        try {
          new Intl.DateTimeFormat("es", { timeZone: s })
          return true
        } catch {
          return false
        }
      }),
    status: z.enum(["propuesta", "confirmada_por_medico", "cancelada"]),
  })
  .strict()
  .refine(
    (v) => v.time !== null || v.status !== "confirmada_por_medico",
    "consultations.validation.proposalWithoutTime",
  )
export const caregiverSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("authorize"),
      operationId: uuid,
      id: uuid,
      name: z.string().trim().min(1).max(300),
      relationship: z.string().trim().min(1).max(300),
      email: z.string().trim().email().max(320),
      scope: z
        .array(z.enum(["indicaciones", "alarmas", "seguimiento"]))
        .min(1)
        .max(3),
      authorization: z.string().trim().min(1).max(2000),
    })
    .strict(),
  z.object({ action: z.literal("revoke"), operationId: uuid, id: uuid }).strict(),
])
export const taskSchema = z
  .object({
    operationId: uuid,
    id: uuid,
    version: z.number().int().nonnegative(),
    dueDate: dateSchema,
    text: z.string().trim().min(1).max(2000),
    status: z.enum(["pendiente", "completada", "cancelada"]),
  })
  .strict()
export const messageSchema = z
  .object({
    operationId: uuid,
    closureId: uuid,
    recipient: z.enum(["paciente", "cuidador"]),
    caregiverId: uuid.nullable(),
    destination: z.string().email().max(320),
    correctionReason: z.string().trim().max(1000),
    confirmed: z.literal(true),
  })
  .strict()
export const processMessageSchema = z
  .object({
    operationId: uuid,
    id: uuid,
    action: z.enum(["process", "reconcile"]),
    outcome: z.enum(["aceptado_por_proveedor", "entregado", "fallido", "incierto", "pendiente"]),
  })
  .strict()
export const POPULATION_KEYS = ["cohorte", "visitas", "triage", "diagnosticos", "genero", "edad", "cobertura", "seguimientos", "derivaciones"] as const
export const populationPreferencesSchema = z
  .object({
    enabled: z
      .array(z.enum(POPULATION_KEYS))
      .max(9)
      .refine((v) => new Set(v).size === v.length),
  })
  .strict()
export const clinicalCommandSchema = z.union([
  z.object({ kind: z.literal("episode"), data: episodeRequestSchema }).strict(),
  z.object({ kind: z.literal("closure"), data: closureSchema }).strict(),
  z.object({ kind: z.literal("appointment"), data: appointmentSchema }).strict(),
  z.object({ kind: z.literal("caregiver"), data: caregiverSchema }).strict(),
  z.object({ kind: z.literal("task"), data: taskSchema }).strict(),
  z.object({ kind: z.literal("message"), data: messageSchema }).strict(),
  z.object({ kind: z.literal("delivery"), data: processMessageSchema }).strict(),
])
