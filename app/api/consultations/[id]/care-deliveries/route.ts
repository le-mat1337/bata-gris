import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { deliveryBody, deliveryClient, deliveryResult } from "@/lib/care/delivery-server"
import { medicalDeliveriesSchema, medicalDeliveryCommandSchema } from "@/lib/care/deliveries"
import { uuid } from "@/lib/care/instruction-server"
type Context = { params: Promise<{ id: string }> }
export async function GET(request: Request, { params }: Context) {
  try {
    const { id } = await params, client = await deliveryClient(id), q = new URL(request.url).searchParams
    if ([...q.keys()].some(k=>k!=="operation")) throw new CareError(400,"careDeliveries.errors.query")
    if (q.has("operation")) { const {data,error} = await client.rpc("care_delivery_receipt",{p_scope:id,p_domain:"medical",p_operation:uuid(q.get("operation")!)}); return deliveryResult(data,error) }
    const {data,error} = await client.rpc("care_delivery_medical_read",{p_consultation:id})
    if (error) throw new CareError(503,"careDeliveries.errors.deliveryUnverified")
    if (!data) throw new CareError(404,"common.errors.accessUnavailable")
    return privateJson(medicalDeliveriesSchema.parse(data))
  } catch(e) { return careFailure(e) }
}
export async function POST(request: Request, {params}: Context) {
  try {
    const {id}=await params, client=await deliveryClient(id), command=await deliveryBody(request,medicalDeliveryCommandSchema)
    const {data,error}=await client.rpc("care_delivery_medical_command",{p_consultation:id,p_command:command})
    return deliveryResult(data,error)
  } catch(e) { return careFailure(e) }
}
