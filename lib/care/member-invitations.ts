import { z } from "zod"
import { emailSchema } from "./contracts"

// CU-10: un integrante activo del círculo (paciente o cuidador/a) invita a otro familiar como
// cuidador/a, sin pasar por administración. Rol, autorización y referencia los fija el servidor;
// administración conserva visibilidad y revocación. Bata Gris no envía la invitación: entrega un
// enlace una sola vez para que la persona lo comparta por su canal.
const uuid = z.string().uuid()
const operation = { operationId: uuid }
export const memberCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("member_invite"),
      ...operation,
      email: emailSchema,
      name: z.string().trim().min(2).max(120),
      relationship: z.string().trim().min(2).max(120),
    })
    .strict(),
  z.object({ kind: z.literal("member_revoke_invitation"), ...operation, invitationId: uuid }).strict(),
  z.object({ kind: z.literal("member_leave"), ...operation }).strict(),
])
export type MemberCommand = z.infer<typeof memberCommandSchema>

export const memberInvitationSchema = z
  .object({
    id: uuid,
    name: z.string(),
    maskedEmail: z.string(),
    status: z.enum(["pending", "accepted", "revoked", "expired"]),
    createdAt: z.string(),
    expiresAt: z.string(),
    createdByName: z.string(),
    self: z.boolean(),
  })
  .strict()
export type MemberInvitation = z.infer<typeof memberInvitationSchema>
export const memberInvitationsReadSchema = z.object({ status: z.literal(200), items: z.array(memberInvitationSchema) }).strict()

export const memberInviteMessages: Record<string, string> = {
  unavailable: "Acceso no disponible",
  invalid: "Revisá los datos.",
  operation_conflict: "Ese pedido ya se usó con otros datos. Volvé a revisar antes de seguir.",
  pending_invitation: "Ya hay una invitación pendiente para ese correo. Revocala antes de crear otra.",
  active_membership: "Esa persona ya forma parte del círculo.",
  circle_limit: "Hay demasiadas invitaciones pendientes en este círculo. Revocá alguna antes de seguir.",
  account_limit: "Alcanzaste el máximo de invitaciones por hoy. Probá mañana.",
  already_accepted: "La invitación ya fue aceptada. Si hay que retirar el acceso, pedíselo a administración.",
  not_inviter: "Solo quien invitó o la persona cuidada pueden revocar esta invitación.",
  patient_cannot_leave: "La persona cuidada no puede salir de su propio círculo desde acá. Pedíselo a administración.",
}
export const memberInviteLink = (token: string) => `/invite/care/${token}`
