import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { deliveryBody, deliveryClient, deliveryResult } from "@/lib/care/delivery-server"
import { careDeliveriesSchema, careDeliveryCommandSchema } from "@/lib/care/deliveries"
import { uuid } from "@/lib/care/instruction-server"
type Context = {params: Promise<{circleId:string}>}
export async function GET(request: Request, {params}:Context) {
  try {
    const {circleId}=await params, client=await deliveryClient(circleId), q=new URL(request.url).searchParams
    if ([...q.keys()].some(k=>k!=="operation")) throw new CareError(400,"careDeliveries.errors.query")
    if(q.has("operation")){const {data,error}=await client.rpc("care_delivery_receipt",{p_scope:circleId,p_domain:"care",p_operation:uuid(q.get("operation")!)});return deliveryResult(data,error)}
    const {data,error}=await client.rpc("care_delivery_read",{p_circle:circleId})
    if(error)throw new CareError(503,"careDeliveries.errors.deliveriesLoad")
    if(!data)throw new CareError(404,"common.errors.accessUnavailable")
    return privateJson(careDeliveriesSchema.parse(data))
  }catch(e){return careFailure(e)}
}
export async function POST(request:Request,{params}:Context){
  try{
    const {circleId}=await params,client=await deliveryClient(circleId),command=await deliveryBody(request,careDeliveryCommandSchema)
    const {data,error}=await client.rpc("care_delivery_command",{p_circle:circleId,p_command:command})
    return deliveryResult(data,error)
  }catch(e){return careFailure(e)}
}
