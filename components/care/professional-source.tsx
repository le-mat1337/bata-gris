"use client"
import { useState } from "react"
import type { InstructionRevision } from "@/lib/care/instructions"
import { professionalLines } from "@/lib/care/summary-presentation"
import { deliveryReceiptSchema, type CareDeliveryCommand } from "@/lib/care/deliveries"
import { useCareIO } from "./use-care-io"
export function ProfessionalSource({revision}:{revision:InstructionRevision}) {
  if(!revision.professionalSource)return null
  return <div className="care-med-note"><strong>Texto profesional protegido</strong>{professionalLines(revision.professionalSource).map(line=><p key={line} className="care-note care-delivery-reference">{line}</p>)}{revision.familyNote&&<><strong>Nota familiar · {revision.familyNote.author.name}</strong><p className="care-literal">{revision.familyNote.text}</p><p className="care-note">{revision.familyNote.author.at}</p></>}</div>
}
export function ProfessionalNote({circleId,instructionId,revision,enabled,onDenied,onSaved}:{circleId:string;instructionId:string;revision:InstructionRevision;enabled:boolean;onDenied:()=>void;onSaved:()=>void}) {
 const io=useCareIO(`/api/care/circles/${circleId}/deliveries`,enabled,onDenied)
 const [text,setText]=useState(revision.familyNote?.text??""),[pending,setPending]=useState<CareDeliveryCommand|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("")
 async function save(){
  const c=pending??{action:"annotate" as const,operationId:crypto.randomUUID(),instructionId,expectedVersion:revision.version,text:text||null,reviewed:true}
  setPending(c);setBusy(true)
  try{deliveryReceiptSchema.parse(await io("",c));setPending(null);setMessage("Nota familiar guardada. El original profesional y la organización se conservan.");onSaved()}
  catch(e){setMessage(e instanceof Error?e.message:"No pudimos comprobar el resultado.")}
  finally{setBusy(false)}
 }
 return <div className="care-form"><label>Nota familiar separada<textarea className="care-input" maxLength={2000} value={text} disabled={!enabled||busy||!!pending} onChange={e=>setText(e.target.value)}/></label><p className="care-note">La nota no corrige el texto profesional ni cambia la pauta.</p><button className="care-btn care-btn-secondary" disabled={!enabled||busy} onClick={()=>void save()}>{pending?"Reintentar la misma nota":"Confirmar nota familiar"}</button>{message&&<p role="status">{message}</p>}{pending&&!busy&&<button className="care-small-button" onClick={()=>{setPending(null);onSaved()}}>Descartar pedido y consultar versión guardada</button>}</div>
}
