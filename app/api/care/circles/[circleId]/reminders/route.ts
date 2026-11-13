import { z } from "zod"
import { instructionClient, uuid } from "@/lib/care/instruction-server"
import { careParse } from "@/lib/care/summary-server"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
import { reminderCommandSchema, reminderSelectionSchema } from "@/lib/care/reminders"
import { browserBinding, pushConfiguration, reminderReply } from "@/lib/care/reminder-server"
import { createAdminClient } from "@/lib/supabase/admin"
type Context = {params:Promise<{circleId:string}>}
export async function GET(request:Request,{params}:Context) {
  try {
    const {circleId} = await params, client = await instructionClient(circleId), q = new URL(request.url).searchParams
    if ([...q.keys()].some(k=>k!=="cursor")) throw new CareError(400,"careReminders.errors.badQuery")
    const {data,error} = await client.rpc("care_reminder_read",{p_circle:circleId,p_cursor:q.has("cursor")?uuid(q.get("cursor")!):null})
    if(error)throw new CareError(503,"careReminders.errors.load")
    if(!data)throw new CareError(404,"common.errors.accessUnavailable")
    const config = pushConfiguration(), binding = await browserBinding()
    let currentDevice = null
    if(binding) {
      const {data:{user}} = await client.auth.getUser()
      const own = await createAdminClient().rpc("care_reminder_device",{p_actor:user?.id,p_binding:binding,p_command:{action:"inspect"}})
      if(own.error)throw new CareError(503,"careReminders.errors.device")
      currentDevice=own.data?.deviceId || null
    }
    const {channelKey,...overview}=data
    return privateJson({...overview,ready:Boolean(config.keys && channelKey===config.keys.publicKey && data.ready),publicKey:config.keys?.publicKey||null,currentDevice,simulation:config.simulation})
  }catch(e){return careFailure(e)}
}
export async function POST(request:Request,{params}:Context) {
  try {
    const {circleId}=await params,client=await instructionClient(circleId),command=await careParse(request,reminderCommandSchema)
    const r=await client.rpc("care_reminder_command",{p_circle:circleId,p_command:command})
    return await reminderReply(r.data,r.error)
  }catch(e){return careFailure(e)}
}
export async function PUT(request:Request,{params}:Context) {
  try {
    const {circleId}=await params,client=await instructionClient(circleId),{selection}=await careParse(request,z.object({selection:reminderSelectionSchema}).strict())
    const r=await client.rpc("care_reminder_preview",{p_circle:circleId,p_selection:selection})
    return await reminderReply(r.data,r.error)
  }catch(e){return careFailure(e)}
}
