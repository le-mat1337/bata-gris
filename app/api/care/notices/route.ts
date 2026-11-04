// C2b (ADR-041): «Avisos para vos». Preferencias de la cuenta sobre el canal de CU-06: el aviso de la mañana y el
// recordatorio del check-in semanal. El dispositivo actual sale de la cookie técnica del navegador, como en los
// recordatorios de un círculo; la base nunca devuelve endpoints ni claves.
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
import { careParse } from "@/lib/care/summary-server"
import { noticeCommandSchema } from "@/lib/care/avisos"
import { browserBinding, pushConfiguration, reminderReply } from "@/lib/care/reminder-server"
export async function GET(request: Request) {
  try {
    if ([...new URL(request.url).searchParams.keys()].length) throw new CareError(400, "Revisá la consulta.")
    const client = await createClient(), { data: { user } } = await client.auth.getUser()
    if (!user) throw new CareError(401, "Volvé a ingresar.")
    const { data, error } = await client.rpc("care_notice_read")
    if (error) throw new CareError(503, "No pudimos consultar tus avisos.")
    if (!data || data.status !== 200) throw new CareError(404, "Acceso no disponible")
    const config = pushConfiguration(), binding = await browserBinding()
    let currentDevice = null
    if (binding) {
      const own = await createAdminClient().rpc("care_reminder_device", { p_actor: user.id, p_binding: binding, p_command: { action: "inspect" } })
      if (own.error) throw new CareError(503, "No pudimos comprobar este dispositivo.")
      currentDevice = own.data?.deviceId || null
    }
    const { channelKey, ...overview } = data
    delete overview.status
    return privateJson({ ...overview, ready: Boolean(config.keys && channelKey === config.keys.publicKey && data.ready), publicKey: config.keys?.publicKey || null, currentDevice, simulation: config.simulation })
  } catch (e) { return careFailure(e) }
}
export async function POST(request: Request) {
  try {
    const client = await createClient(), { data: { user } } = await client.auth.getUser()
    if (!user) throw new CareError(401, "Volvé a ingresar.")
    const command = await careParse(request, noticeCommandSchema)
    const r = await client.rpc("care_notice_command", { p_command: command })
    if (r.data?.code === "missing_device") return privateJson({ code: "missing_device", error: "Elegí al menos un dispositivo vinculado." }, 400)
    return reminderReply(r.data, r.error)
  } catch (e) { return careFailure(e) }
}
