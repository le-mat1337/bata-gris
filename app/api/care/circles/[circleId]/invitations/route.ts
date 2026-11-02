import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { instructionClient, limitedBody, sameOrigin } from "@/lib/care/instruction-server"
import { generateInviteToken, hashInviteToken } from "@/lib/admin/tokens"
import { memberCommandSchema, memberInvitationsReadSchema, memberInviteLink, memberInviteMessages } from "@/lib/care/member-invitations"
import { appUrl } from "@/lib/auth/app-url"
import { sendMail } from "@/lib/mail/send"
import { careInviteMail } from "@/lib/mail/templates"
type Context = { params: Promise<{ circleId: string }> }

// CU-10: invitaciones de familiares creadas por integrantes del círculo y baja propia. Sesión
// ordinaria y RPC con comprobación de vínculo; el enlace crudo se muestra una sola vez y nunca se
// guarda ni se registra.
function failed(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "No pudimos comprobar el resultado. Reintentá el mismo pedido antes de crear otro.")
  if (data.status !== 200) throw new CareError(data.status, memberInviteMessages[data.code ?? ""] ?? (data.status === 404 ? "Acceso no disponible" : "Revisá los datos."))
  return data as { status: 200; replayed?: boolean } & Record<string, unknown>
}
export async function GET(request: Request, { params }: Context) {
  try {
    const { circleId } = await params
    if ([...new URL(request.url).searchParams.keys()].length) throw new CareError(400, "Revisá la consulta.")
    const client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_member_invitations", { p_circle: circleId })
    return privateJson(memberInvitationsReadSchema.parse(failed(data, error)))
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    sameOrigin(request)
    const { circleId } = await params
    let raw: unknown
    try {
      raw = JSON.parse((await limitedBody(request, 4096)).toString("utf8"))
    } catch (e) {
      if (e instanceof CareError) throw e
      throw new CareError(400, "Revisá los datos.")
    }
    const parsed = memberCommandSchema.safeParse(raw)
    if (!parsed.success) throw new CareError(400, "Revisá los datos.")
    const command = parsed.data
    const client = await instructionClient(circleId)
    if (command.kind === "member_invite") {
      const token = generateInviteToken()
      const { data, error } = await client.rpc("care_member_invite", { p_circle: circleId, p_command: command, p_token_hash: hashInviteToken(token) })
      const ok = failed(data, error)
      if (ok.replayed) return privateJson({ ...ok, link: null, mailSent: false })
      // ADR-034: también por mail, con el nombre de quien invita y sin datos de la persona cuidada.
      let mailSent = false
      try {
        const inviter = await client.from("care_profiles").select("name").maybeSingle()
        if (typeof ok.expiresAt === "string")
          mailSent = (await sendMail(command.email, careInviteMail({ name: command.name, link: await appUrl(memberInviteLink(token)), expiresAt: ok.expiresAt, inviter: inviter.data?.name ?? null }))).ok
      } catch {
        /* El enlace se muestra igual para compartirlo. */
      }
      return privateJson({ ...ok, link: memberInviteLink(token), mailSent })
    }
    const { data, error } = await client.rpc(command.kind === "member_leave" ? "care_member_leave" : "care_member_invitation_revoke", { p_circle: circleId, p_command: command })
    return privateJson(failed(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
