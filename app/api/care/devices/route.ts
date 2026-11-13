import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { careParse } from "@/lib/care/summary-server"
import { reminderRegisterSchema, allowedPushEndpoint } from "@/lib/care/reminders"
import { browserBinding, pushConfiguration, reminderReply, subscriptionKeyValid, unbindBrowser } from "@/lib/care/reminder-server"
async function actor() {
  const client=await createClient(),{data:{user}}=await client.auth.getUser()
  if(!user)throw new CareError(401,"careReminders.errors.signIn")
  const {data,error}=await client.rpc("care_session_read")
  if(error)throw new CareError(503,"careReminders.errors.account")
  if(!data?.profile)throw new CareError(404,"common.errors.accessUnavailable")
  return user.id
}
// Prepare cookie before asking browser permission; no provider traffic here.
export async function PUT(request:Request) {
  try { const id=await actor(); await careParse(request,z.object({prepare:z.literal(true)}).strict()); await browserBinding(true);await unbindBrowser(id);return privateJson({status:200}) }
  catch(e){return careFailure(e)}
}
export async function POST(request:Request) {
  try {
    const id=await actor(),input=await careParse(request,reminderRegisterSchema),binding=await browserBinding()
    if(!pushConfiguration().keys)throw new CareError(503,"careReminders.errors.channelOff")
    if(!binding || !allowedPushEndpoint(input.subscription.endpoint) || !subscriptionKeyValid(input.subscription.keys.p256dh))throw new CareError(400,"careReminders.errors.subscription")
    const r=await createAdminClient().rpc("care_reminder_device",{p_actor:id,p_binding:binding,p_command:input})
    return await reminderReply(r.data,r.error)
  }catch(e){return careFailure(e)}
}
