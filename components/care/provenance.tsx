"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { useEffect, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { z } from "zod"
import { instructionContentSchema } from "@/lib/care/instructions"
import { instructionSpeech } from "@/lib/care/assistance-presentation"
import { formatList } from "@/lib/i18n/format"
import { useCareAssistance, useCareLocale } from "./assistance-provider"
import { CareReader } from "./care-reader"
const rowSchema = z.object({version:z.number(),key:z.string().nullable(),name:z.string(),at:z.string(),evidence:z.array(z.object({channel:z.enum(["photo","voice","text"]),model:z.string(),prompt:z.string(),field:z.string(),proposal:z.unknown()})),confirmed:z.unknown()})
type Row = z.infer<typeof rowSchema>
export function CareProvenance({ target, id, occasionKey }: { target:"instruction"|"news"|"follow"; id:string; occasionKey?:string|null }) {
  const t=useTranslations("careInstructions.provenance"), ti=useTranslations("careInstructions"), ta=useTranslations("careAssist"), locale=useLocale(), voice=useCareLocale()
  const assist=useCareAssistance(), [rows,setRows]=useState<Row[] | null>(null),[error,setError]=useState("")
  const request=assist?.request, enabled=assist?.enabled
  const failed=t("error")
  useEffect(()=>{
    let alive=true
    if (enabled && request) void request(`?target=${target}&entity=${id}`).then(async r=>{if(!r.ok) throw Error();const data=await r.json();const parsed=z.array(rowSchema).parse(data.history);if(alive)setRows(occasionKey === undefined ? parsed : parsed.filter(row=>row.key===occasionKey))}).catch(()=>{if(alive)setError(failed)})
    return ()=>{alive=false}
  },[id,target,occasionKey,enabled,request,failed])
  return <details className="care-history"><summary>{t("summary")}</summary>{error && <p>{error}</p>}{rows?.length===0 && <p>{t("manual")}</p>}{rows?.map((r,i)=><div key={i}><h4>{t("assisted",{version:r.version,channels:formatList(locale,[...new Set(r.evidence.map(e=>e.channel))].map(c=>t(`channels.${c}`)))})}</h4><p>{t("confirmedBy",{name:r.name,at:sentence(careDateTime(r.at,undefined,locale))})}</p>{r.evidence.map((e,j)=>{
    const content=instructionContentSchema.safeParse((e.proposal as {content?:unknown})?.content)
    const original=typeof (e.proposal as {text?:unknown})?.text === "string" ? (e.proposal as {text:string}).text : ""
    return <details key={j}><summary>{t("proposal",{field:e.field})}</summary><p className="care-note">{t("processor",{model:e.model,prompt:e.prompt})}</p>{content.success ? <>{instructionSpeech(content.data,{assist:ta,instructions:ti},voice).map(s=><div key={s.title}><strong>{s.title}</strong>{s.lines.map((line,k)=><p className="care-literal" key={k}>{line}</p>)}</div>)}<CareReader label={t("listenProposal")} sections={instructionSpeech(content.data,{assist:ta,instructions:ti},voice)}/></> : <><p className="care-literal">{original}</p><CareReader label={t("listenTranscription")} sections={[{title:t("transcriptionTitle"),lines:[original]}]}/></>}<p className="care-note">{t("finalCorrection")}</p></details>
  })}</div>)}</details>
}
