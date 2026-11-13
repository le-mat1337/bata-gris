"use client"
import { useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import type { InstructionRevision } from "@/lib/care/instructions"
import { professionalSourceLines } from "@/lib/care/summary-presentation"
import { deliveryReceiptSchema, type CareDeliveryCommand } from "@/lib/care/deliveries"
import { useCareIO } from "./use-care-io"
export function ProfessionalSource({revision}:{revision:InstructionRevision}) {
  const t=useTranslations("careInstructions.professional"), ts=useTranslations("careSummaries"), locale=useLocale()
  if(!revision.professionalSource)return null
  return <div className="care-med-note"><strong>{t("protected")}</strong>{professionalSourceLines(revision.professionalSource,ts,locale).map(line=><p key={line} className="care-note care-delivery-reference">{line}</p>)}{revision.familyNote&&<><strong>{t("familyNoteBy",{name:revision.familyNote.author.name})}</strong><p className="care-literal">{revision.familyNote.text}</p><p className="care-note">{revision.familyNote.author.at}</p></>}</div>
}
export function ProfessionalNote({circleId,instructionId,revision,enabled,onDenied,onSaved}:{circleId:string;instructionId:string;revision:InstructionRevision;enabled:boolean;onDenied:()=>void;onSaved:()=>void}) {
 const t=useTranslations("careInstructions.professional")
 const io=useCareIO(`/api/care/circles/${circleId}/deliveries`,enabled,onDenied)
 const [text,setText]=useState(revision.familyNote?.text??""),[pending,setPending]=useState<CareDeliveryCommand|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("")
 async function save(){
  const c=pending??{action:"annotate" as const,operationId:crypto.randomUUID(),instructionId,expectedVersion:revision.version,text:text||null,reviewed:true}
  setPending(c);setBusy(true)
  try{deliveryReceiptSchema.parse(await io("",c));setPending(null);setMessage(t("saved"));onSaved()}
  catch(e){setMessage(e instanceof Error?e.message:t("resultUnverified"))}
  finally{setBusy(false)}
 }
 return <div className="care-form"><label>{t("noteLabel")}<textarea className="care-input" maxLength={2000} value={text} disabled={!enabled||busy||!!pending} onChange={e=>setText(e.target.value)}/></label><p className="care-note">{t("noteHelp")}</p><button className="care-btn care-btn-secondary" disabled={!enabled||busy} onClick={()=>void save()}>{pending?t("retry"):t("confirm")}</button>{message&&<p role="status">{message}</p>}{pending&&!busy&&<button className="care-small-button" onClick={()=>{setPending(null);onSaved()}}>{t("discard")}</button>}</div>
}
