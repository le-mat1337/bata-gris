import { notFound } from "next/navigation"
import { clinicalSession } from "@/lib/clinical/server"
import { MedicalDeliveriesPanel } from "@/components/consultations/care-deliveries"
export default async function Page({params}:{params:Promise<{id:string}>}) {
 const {id}=await params,auth=await clinicalSession(id)
 if(auth.response)notFound()
 const {data,error}=await auth.client.rpc("care_delivery_medical_read",{p_consultation:id})
 if(error||!data)notFound()
 return <MedicalDeliveriesPanel key={id} id={id}/>
}
