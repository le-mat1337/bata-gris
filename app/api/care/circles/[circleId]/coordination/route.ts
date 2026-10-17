import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { instructionClient, limitedBody, sameOrigin, uuid } from "@/lib/care/instruction-server"
import { coordinationCommandSchema, coordinationReadSchema } from "@/lib/care/coordination"
type Context = { params: Promise<{ circleId: string }> }
const messages: Record<string,string> = {
  recipient_unavailable: "La persona elegida ya no está disponible. Revisá los integrantes; tu acceso no cambió.",
  proposal_unavailable: "La propuesta venció o perdió vigencia. Actualizá y revisá la historia.",
  coordination_unavailable: "La organización se cerró o su fuente cambió. Revisá la organización.",
  version_conflict: "Otra persona cambió la coordinación. Actualizá y volvé a revisar antes de confirmar.",
  operation_conflict: "Esta operación ya se usó con otro contenido.",
  actor_conflict: "Esta acción corresponde al destinatario, proponente o responsable indicado.",
  state_conflict: "Ya hay una responsabilidad o propuesta. Actualizá y revisá el estado.",
  source_conflict: "La fuente no coincide con la organización elegida.",
  invalid_scope: "Elegí un último día dentro de los próximos 31 días y del período de la organización.",
}
function result(data: {status:number;code?:string}|null,error:unknown) {
  if(error || !data) throw new CareError(503,"No pudimos comprobar el resultado. Consultá el recibo o reintentá la misma operación.")
  if(data.status!==200) return privateJson({error:messages[data.code||""] || (data.status===404 ? "Acceso no disponible" : "Revisá la operación."),code:data.code},data.status)
  return privateJson(data)
}
export async function GET(request: Request,{params}:Context) {
  try {
    const {circleId}=await params, client=await instructionClient(circleId), q=new URL(request.url).searchParams
    if([...q.keys()].some(k=>!["schedule","operation","before"].includes(k))) throw new CareError(400,"Revisá la consulta.")
    if(q.has("operation")) {
      const {data,error}=await client.rpc("care_coordination_receipt",{p_circle:circleId,p_operation:uuid(q.get("operation")!)})
      return result(data,error)
    }
    const before=q.has("before") ? Number(q.get("before")) : null
    if(before!==null&&(!Number.isSafeInteger(before)||before<1||!q.has("schedule"))) throw new CareError(400,"Revisá la página de historia.")
    const {data,error}=await client.rpc("care_coordination_read",{p_circle:circleId,p_schedule:q.has("schedule")?uuid(q.get("schedule")!):null,p_before:before})
    if(error) throw new CareError(503,"No pudimos consultar la coordinación. Reintentá.")
    if(!data) throw new CareError(404,"Acceso no disponible")
    return privateJson(coordinationReadSchema.parse(data))
  } catch(e) {return careFailure(e)}
}
export async function POST(request:Request,{params}:Context) {
  try {
    sameOrigin(request)
    const {circleId}=await params,client=await instructionClient(circleId)
    let input:unknown
    try {input=JSON.parse((await limitedBody(request,8192)).toString("utf8"))} catch(e) {if(e instanceof CareError)throw e;throw new CareError(400,"Revisá la carga.")}
    const parsed=coordinationCommandSchema.safeParse(input)
    if(!parsed.success)throw new CareError(400,"Revisá los campos de coordinación.")
    const {data,error}=await client.rpc("care_coordination_command",{p_circle:circleId,p_command:parsed.data})
    return result(data,error)
  } catch(e) {return careFailure(e)}
}
