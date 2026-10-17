import { createAdminClient } from "@/lib/supabase/admin"
import { privateJson, CareError } from "@/lib/care/server"
import { limitedBody } from "@/lib/care/instruction-server"
import { pushConfiguration, workerAuthorized } from "@/lib/care/reminder-server"
import { dispatchReminder } from "@/lib/care/reminder-dispatch"
export const runtime="nodejs"
export const maxDuration=60
export async function POST(request:Request) {
  if(!workerAuthorized(request))return privateJson({error:"No disponible"},401)
  const config=pushConfiguration()
  if(!config.keys)return privateJson({error:"Canal deshabilitado"},503)
  try {
    const body=JSON.parse((await limitedBody(request,32)).toString("utf8"))
    if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length)return privateJson({error:"Pedido inválido"},400)
    const client=createAdminClient(),claim=await client.rpc("care_reminder_claim",{p_public_key:config.keys.publicKey})
    if(claim.error || !Array.isArray(claim.data))throw Error()
    let processed=0
    for(const job of claim.data) {
      const authorized=await client.rpc("care_reminder_authorize",{p_id:job.id,p_lease:job.lease})
      if(authorized.error)throw Error()
      if(!authorized.data)continue
      const result=await dispatchReminder(authorized.data,config.keys)
      const finish=await client.rpc("care_reminder_finish",{p_id:job.id,p_lease:job.lease,p_result:result})
      if(finish.error || !finish.data)throw Error() // durable authorization recovers as uncertain
      processed++
    }
    return privateJson({processed})
  }catch(e){
    if(e instanceof CareError && e.status<500)return privateJson({error:"Pedido inválido"},e.status)
    if(e instanceof SyntaxError)return privateJson({error:"Pedido inválido"},400)
    return privateJson({error:"No se pudo completar el ciclo; se conserva el estado durable."},503)
  }
}
