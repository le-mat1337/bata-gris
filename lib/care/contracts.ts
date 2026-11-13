import { z } from "zod"
import { passwordSchema } from "@/lib/auth/password-policy"

export const careRoleSchema = z.enum(["patient", "caregiver"])
export type CareRole = z.infer<typeof careRoleSchema>
// CU-11: además de los vínculos con una ficha de hospital, la familia puede cargar a la persona («personal»):
// sin paciente ni hospital, con sus datos visibles en `person`. Sin `kind` se lee como hospital (formato anterior).
export const carePersonSchema = z
  .object({ conditions: z.array(z.string()).max(20), conditionOther: z.string().nullable(), version: z.number().int().min(1) })
  .strict()
export type CarePerson = z.infer<typeof carePersonSchema>
export const carePatientSummarySchema = z
  .object({
    circleId: z.string().uuid(),
    patientId: z.string().uuid().nullable(),
    name: z.string(),
    birthDate: z.string().nullable(),
    hospitalId: z.string().uuid().nullable(),
    hospitalName: z.string().nullable(),
    role: careRoleSchema,
    kind: z.enum(["hospital", "personal"]).default("hospital"),
    person: carePersonSchema.nullable().default(null),
  })
  .strict()
  .refine(
    (p) =>
      p.kind === "hospital"
        ? p.patientId !== null && p.hospitalId !== null && p.hospitalName !== null && p.person === null
        : p.patientId === null && p.hospitalId === null && p.hospitalName === null && p.person !== null,
    // i18n-ignore: integridad de lo que devuelve la base; no se muestra
    "Vínculo inconsistente",
  )
export type CarePatientSummary = z.infer<typeof carePatientSummarySchema>
export const careSessionSchema = z
  .object({
    profile: z.object({ userId: z.string().uuid(), name: z.string() }).strict().nullable(),
    patients: z.array(carePatientSummarySchema),
  })
  .strict()
export type CareSession = z.infer<typeof careSessionSchema>
export const emailSchema = z.string().trim().toLowerCase().email().max(320)
const inviteBase = {
  operationId: z.string().uuid(),
  patientId: z.string().uuid(),
  hospitalId: z.string().uuid(),
  email: emailSchema,
  name: z.string().trim().min(2).max(120),
}
export const careInviteInputSchema = z.discriminatedUnion("role", [
  z
    .object({
      ...inviteBase,
      role: z.literal("patient"),
      identityVerified: z.literal(true),
    })
    .strict(),
  z
    .object({
      ...inviteBase,
      role: z.literal("caregiver"),
      relationship: z.string().trim().min(2).max(120),
      authorizedBy: z.enum(["patient", "representative"]),
      authorizationReference: z.string().trim().min(10).max(500),
    })
    .strict(),
])
export type CareInviteInput = z.infer<typeof careInviteInputSchema>
const operation = { operationId: z.string().uuid() }
export const careCommandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("invite"), input: careInviteInputSchema }).strict(),
  z
    .object({
      kind: z.literal("revoke_invitation"),
      ...operation,
      invitationId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("revoke_membership"),
      ...operation,
      membershipId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("create_reset"),
      ...operation,
      userId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("revoke_reset"),
      ...operation,
      resetId: z.string().uuid(),
    })
    .strict(),
  // ADR-034: cuenta del portal sin ficha de hospital. `replace` revoca la pendiente («Reenviar»).
  z
    .object({
      kind: z.literal("invite_account"),
      ...operation,
      email: emailSchema,
      name: z.string().trim().min(2).max(120),
      replace: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      kind: z.literal("revoke_account_invitation"),
      ...operation,
      invitationId: z.string().uuid(),
    })
    .strict(),
])
export type CareCommand = z.infer<typeof careCommandSchema>
export const careSearchSchema = z
  .object({
    hospitalId: z.string().uuid(),
    query: z.string().trim().max(100),
    cursor: z.string().uuid().nullable().default(null),
  })
  .strict()
export const carePasswordSchema = z
  .object({
    password: passwordSchema,
    confirmation: passwordSchema,
  })
  .strict()
  .refine((v) => v.password === v.confirmation, "careAccess.validation.passwordsMatch")
export const careTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
// Deliberately do not decode: percent-encoded alternatives and arbitrary destinations fail closed.
export function careInviteReturn(value: unknown): string | null {
  return typeof value === "string" && /^\/invite\/care\/[A-Za-z0-9_-]{43}$/.test(value)
    ? value
    : null
}
// A notice reference is only navigation. The destination checks account and membership again.
// Un aviso abierto sin sesión vuelve a su pantalla después de ingresar: el de un recordatorio (CU-06), «Tu día de hoy» y
// el check-in semanal (C2b). Rutas exactas, sin consulta.
const NOTICE_PATHS = ["/cuidado/hoy", "/cuidado/bienestar/semana"]
export function careNoticeReturn(value: unknown): string | null {
  if (typeof value !== "string") return null
  return NOTICE_PATHS.includes(value) || /^\/cuidado\/avisos\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : null
}
export function careLoginReturn(value: unknown) { return careInviteReturn(value) ?? careNoticeReturn(value) }

export type CareAdminPatient = {
  id: string
  hospital_id: string
  full_name: string
  dni: string | null
  document_type: string | null
  document_country: string | null
  birth_date: string | null
}
export type CareInvitation = {
  id: string
  email: string
  name: string
  role: CareRole
  relationship: string | null
  authorized_by: string | null
  authorization_reference: string | null
  identity_verified: boolean
  created_by: string
  created_at: string
  expires_at: string
  status: string
  /** CU-10: membresía de quien invitó desde el círculo; null si invitó administración. */
  invited_by_membership: string | null
  invitedByName: string | null
}
export type CareMembership = {
  id: string
  user_id: string
  role: CareRole
  created_at: string
  revoked_at: string | null
  revoked_by: string | null
  name: string
  invitationEmail: string
  hasStaffAccess: boolean
}
export type CareReset = {
  id: string
  user_id: string
  status: string
  expires_at: string
  created_at: string
}
export type CareAdminDetail = {
  patient: CareAdminPatient
  invitations: CareInvitation[]
  memberships: CareMembership[]
  resets: CareReset[]
}
