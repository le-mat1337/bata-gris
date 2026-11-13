import { z } from "zod"
import { careParse } from "@/lib/care/summary-server"
import { createClient } from "@/lib/supabase/server"
import { uuid, sameOrigin } from "@/lib/care/instruction-server"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
export async function POST(request:Request,{params}:{params:Promise<{noticeId:string}>}) {
  try {
    sameOrigin(request)
    await careParse(request,z.object({}).strict())
    const {noticeId}=await params,client=await createClient(),{data:{user}}=await client.auth.getUser()
    if(!user)throw new CareError(401,"careReminders.errors.signIn")
    const {data,error}=await client.rpc("care_reminder_open",{p_id:uuid(noticeId)})
    if(error)throw new CareError(503,"careReminders.errors.notice")
    if(!data)throw new CareError(404,"careReminders.errors.noticeUnavailable")
    return privateJson(data)
  }catch(e){return careFailure(e)}
}
