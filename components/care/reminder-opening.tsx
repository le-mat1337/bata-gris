"use client"
import { useEffect, useState } from "react"
import { z } from "zod"
import { useCareIO } from "./use-care-io"
import { carePatientSummarySchema } from "@/lib/care/contracts"
import { occasionSchema, occasionState } from "@/lib/care/follow-up"
import { instructionRevisionSchema } from "@/lib/care/instructions"
import { reminderReasons, reminderStates } from "@/lib/care/reminders"
import { useCareAssistance } from "./assistance-provider"
import { InstructionSummary } from "./instruction-summary"
const openingSchema=z.object({patient:carePatientSummarySchema,scheduleId:z.string().uuid(),date:z.string(),key:z.string(),occasion:occasionSchema.nullable(),source:instructionRevisionSchema,noticeAt:z.string().datetime({offset:true}),expiresAt:z.string().datetime({offset:true}),zone:z.string(),state:z.string(),reason:z.string().nullable()}).strict()
export function ReminderOpening({id,enabled,onDenied}:{id:string;enabled:boolean;onDenied:()=>void}) {
  const locale=useCareAssistance()?.locale||"es-AR"
  const io=useCareIO(`/api/care/reminders/${id}`,enabled,onDenied)
  const [data,setData]=useState<z.infer<typeof openingSchema>|null>(null),[error,setError]=useState("")
  useEffect(()=>{
    let active=true
    const read=async()=>{try{const d=openingSchema.parse(await io("",{}));if(active){setData(d);setError("")}}catch{if(active){setData(null);setError("No pudimos comprobar este aviso.")}}}
    if(enabled)void read()
    const timer=setInterval(()=>{if(enabled)void read()},15000)
    return()=>{active=false;clearInterval(timer)}
  },[enabled,io])
  return <section className="care-card care-opening" aria-label="Ocasión del recordatorio"><h2>Tu recordatorio</h2>
    {error&&<p role="alert">{error}</p>}
    {!data&&!error&&<p>Comprobando ocasión…</p>}
    {data&&<><p><strong>{data.patient.name}</strong> · {data.patient.hospitalName}</p><p>{data.date} · {data.occasion?.label} · {data.zone}</p>
      <p>Hora de la ocasión: {data.occasion?.at?new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short",timeZone:data.zone}).format(new Date(data.occasion.at)):"sin hora en la organización"}. Aviso personal: {new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short",timeZone:data.zone}).format(new Date(data.noticeAt))} · {data.zone}.</p>
      <p>Estado del aviso: {reminderStates[data.state as keyof typeof reminderStates]||data.state}. {data.reason&&reminderReasons[data.reason]}</p>
      <p className="care-note">Abrir o descartar este aviso no registra lo ocurrido. El aviso no valida ni modifica la pauta.</p>
      <InstructionSummary content={data.source.content} revision={data.source}/>
      {data.occasion&&<p>{occasionState(data.occasion,data.zone,new Date())}</p>}
      <a className="care-btn" href={`/cuidado/${data.patient.circleId}?schedule=${data.scheduleId}&date=${data.date}&occasion=${encodeURIComponent(data.key)}#seguimiento`}>Ver esta ocasión en Seguimiento</a>
    </>}
  </section>
}
