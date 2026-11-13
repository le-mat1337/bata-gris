import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { instructionClient, limitedBody, sameOrigin, uuid } from "@/lib/care/instruction-server"
import { coordinationCommandSchema, coordinationReadSchema } from "@/lib/care/coordination"
import { translateMessage, type MessageKey } from "@/lib/i18n/server"
type Context = { params: Promise<{ circleId: string }> }
// Código de la RPC → clave del mensaje (ADR-042), traducido con el idioma del pedido.
const messages: Record<string, MessageKey> = {
  recipient_unavailable: "careNetwork.coordination.errors.recipientUnavailable",
  proposal_unavailable: "careNetwork.coordination.errors.proposalUnavailable",
  coordination_unavailable: "careNetwork.coordination.errors.coordinationUnavailable",
  version_conflict: "careNetwork.coordination.errors.versionConflict",
  operation_conflict: "careNetwork.coordination.errors.operationConflict",
  actor_conflict: "careNetwork.coordination.errors.actorConflict",
  state_conflict: "careNetwork.coordination.errors.stateConflict",
  source_conflict: "careNetwork.coordination.errors.sourceConflict",
  invalid_scope: "careNetwork.coordination.errors.invalidScope",
}
async function result(data: {status:number;code?:string}|null,error:unknown) {
  if(error || !data) throw new CareError(503,"careNetwork.coordination.errors.unconfirmed")
  if(data.status!==200) return privateJson({error:await translateMessage(messages[data.code||""] || (data.status===404 ? "common.errors.accessUnavailable" : "careNetwork.coordination.errors.checkOperation")),code:data.code},data.status)
  return privateJson(data)
}
export async function GET(request: Request,{params}:Context) {
  try {
    const {circleId}=await params, client=await instructionClient(circleId), q=new URL(request.url).searchParams
    if([...q.keys()].some(k=>!["schedule","operation","before"].includes(k))) throw new CareError(400,"careNetwork.errors.checkRequest")
    if(q.has("operation")) {
      const {data,error}=await client.rpc("care_coordination_receipt",{p_circle:circleId,p_operation:uuid(q.get("operation")!)})
      return await result(data,error)
    }
    const before=q.has("before") ? Number(q.get("before")) : null
    if(before!==null&&(!Number.isSafeInteger(before)||before<1||!q.has("schedule"))) throw new CareError(400,"careNetwork.coordination.errors.checkHistoryPage")
    const {data,error}=await client.rpc("care_coordination_read",{p_circle:circleId,p_schedule:q.has("schedule")?uuid(q.get("schedule")!):null,p_before:before})
    if(error) throw new CareError(503,"careNetwork.coordination.errors.loadFailed")
    if(!data) throw new CareError(404,"common.errors.accessUnavailable")
    return privateJson(coordinationReadSchema.parse(data))
  } catch(e) {return careFailure(e)}
}
export async function POST(request:Request,{params}:Context) {
  try {
    sameOrigin(request)
    const {circleId}=await params,client=await instructionClient(circleId)
    let input:unknown
    try {input=JSON.parse((await limitedBody(request,8192)).toString("utf8"))} catch(e) {if(e instanceof CareError)throw e;throw new CareError(400,"careNetwork.coordination.errors.checkPayload")}
    const parsed=coordinationCommandSchema.safeParse(input)
    if(!parsed.success)throw new CareError(400,"careNetwork.coordination.errors.checkFields")
    const {data,error}=await client.rpc("care_coordination_command",{p_circle:circleId,p_command:parsed.data})
    return await result(data,error)
  } catch(e) {return careFailure(e)}
}
