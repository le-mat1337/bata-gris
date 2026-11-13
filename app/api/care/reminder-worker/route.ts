import { createAdminClient } from "@/lib/supabase/admin"
import { privateJson, CareError } from "@/lib/care/server"
import { limitedBody } from "@/lib/care/instruction-server"
import { pushConfiguration, workerAuthorized } from "@/lib/care/reminder-server"
import { dispatchReminder, noticePayload, type NoticeWork } from "@/lib/care/reminder-dispatch"
import { pendientesDelDia } from "@/lib/care/hoy"
// Respuestas solo para el cron con el secreto del worker: no las lee una persona ni llevan contenido (ADR-042).
export const runtime="nodejs"
export const maxDuration=60
export async function POST(request:Request) {
  if(!workerAuthorized(request))return privateJson({error:"No disponible"},401) // i18n-ignore: respuesta técnica al cron del worker
  const config=pushConfiguration()
  if(!config.keys)return privateJson({error:"Canal deshabilitado"},503) // i18n-ignore: respuesta técnica al cron del worker
  try {
    const body=JSON.parse((await limitedBody(request,32)).toString("utf8"))
    if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length)return privateJson({error:"Pedido inválido"},400) // i18n-ignore: respuesta técnica al cron del worker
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
    // C2b (ADR-041): avisos de la cuenta con la capacidad que queda en este ciclo (ocho en total, dentro de los 60 s).
    const restante=8-claim.data.length
    const notices=restante>0?await client.rpc("care_notice_claim",{p_public_key:config.keys.publicKey,p_limit:restante}):{data:[],error:null}
    if(notices.error || !Array.isArray(notices.data))throw Error()
    for(const job of notices.data) {
      const authorized=await client.rpc("care_notice_authorize",{p_id:job.id,p_lease:job.lease})
      if(authorized.error)throw Error()
      if(!authorized.data)continue
      const work=authorized.data as NoticeWork & {dia:Parameters<typeof pendientesDelDia>[0]|null}
      // «Tenés N cosas para hoy» con las reglas de «Tu día de hoy»; sin nada pendiente no se envía.
      const n=work.kind==="dia"&&work.dia?pendientesDelDia(work.dia):null
      const result=work.kind==="dia"&&!n?"nothing":await dispatchReminder(work,config.keys,fetch,noticePayload(work,n))
      const finish=await client.rpc("care_notice_finish",{p_id:job.id,p_lease:job.lease,p_result:result})
      if(finish.error || !finish.data)throw Error()
      processed++
    }
    return privateJson({processed})
  }catch(e){
    if(e instanceof CareError && e.status<500)return privateJson({error:"Pedido inválido"},e.status) // i18n-ignore: respuesta técnica al cron del worker
    if(e instanceof SyntaxError)return privateJson({error:"Pedido inválido"},400) // i18n-ignore: respuesta técnica al cron del worker
    return privateJson({error:"No se pudo completar el ciclo; se conserva el estado durable."},503) // i18n-ignore: respuesta técnica al cron del worker
  }
}
