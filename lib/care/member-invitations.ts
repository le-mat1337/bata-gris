import { z } from "zod"
import { emailSchema } from "./contracts"
import type { MessageKey } from "@/lib/i18n/server"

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

// Código de las RPC → clave del mensaje (ADR-042): careFailure lo traduce con el idioma del pedido.
export const memberInviteMessages: Record<string, MessageKey> = {
  unavailable: "common.errors.accessUnavailable",
  invalid: "careNetwork.errors.checkData",
  operation_conflict: "careNetwork.invite.errors.operationConflict",
  pending_invitation: "careNetwork.invite.errors.pendingInvitation",
  active_membership: "careNetwork.invite.errors.activeMembership",
  circle_limit: "careNetwork.invite.errors.circleLimit",
  account_limit: "careNetwork.invite.errors.accountLimit",
  already_accepted: "careNetwork.invite.errors.alreadyAccepted",
  not_inviter: "careNetwork.invite.errors.notInviter",
  patient_cannot_leave: "careNetwork.invite.errors.patientCannotLeave",
}
export const memberInviteLink = (token: string) => `/invite/care/${token}`
