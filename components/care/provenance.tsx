"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { useEffect, useState } from "react"
import { z } from "zod"
import { instructionContentSchema } from "@/lib/care/instructions"
import { instructionSpeech } from "@/lib/care/assistance-presentation"
import { useCareAssistance } from "./assistance-provider"
import { CareReader } from "./care-reader"
const rowSchema = z.object({version:z.number(),key:z.string().nullable(),name:z.string(),at:z.string(),evidence:z.array(z.object({channel:z.enum(["photo","voice","text"]),model:z.string(),prompt:z.string(),field:z.string(),proposal:z.unknown()})),confirmed:z.unknown()})
type Row = z.infer<typeof rowSchema>
export function CareProvenance({ target, id, occasionKey }: { target:"instruction"|"news"|"follow"; id:string; occasionKey?:string|null }) {
  const assist=useCareAssistance(), [rows,setRows]=useState<Row[] | null>(null),[error,setError]=useState("")
  const request=assist?.request, enabled=assist?.enabled
  useEffect(()=>{
    let alive=true
    if (enabled && request) void request(`?target=${target}&entity=${id}`).then(async r=>{if(!r.ok) throw Error();const data=await r.json();const parsed=z.array(rowSchema).parse(data.history);if(alive)setRows(occasionKey === undefined ? parsed : parsed.filter(row=>row.key===occasionKey))}).catch(()=>{if(alive)setError("No pudimos comprobar la procedencia de asistencia.")})
    return ()=>{alive=false}
  },[id,target,occasionKey,enabled,request])
  return <details className="care-history"><summary>Procedencia de la carga familiar</summary>{error && <p>{error}</p>}{rows?.length===0 && <p>Carga familiar manual · sin asistencia registrada en estas revisiones.</p>}{rows?.map((r,i)=><div key={i}><h4>Versión {r.version} · Carga familiar asistida por {[...new Set(r.evidence.map(e=>({photo:"foto",voice:"voz",text:"texto"})[e.channel]))].join(" y ")}</h4><p>Confirmó {r.name} · {sentence(careDateTime(r.at))} No es validación médica.</p>{r.evidence.map((e,j)=>{
    const content=instructionContentSchema.safeParse((e.proposal as {content?:unknown})?.content)
    const original=typeof (e.proposal as {text?:unknown})?.text === "string" ? (e.proposal as {text:string}).text : ""
    return <details key={j}><summary>Propuesta recibida · {e.field}</summary><p className="care-note">Procesador {e.model} · {e.prompt}. Original descartado por la asistencia; el respaldo, si existe, se consulta por separado.</p>{content.success ? <>{instructionSpeech(content.data).map(s=><div key={s.title}><strong>{s.title}</strong>{s.lines.map((line,k)=><p className="care-literal" key={k}>{line}</p>)}</div>)}<CareReader label="Escuchar propuesta original" sections={instructionSpeech(content.data)}/></> : <><p className="care-literal">{original}</p><CareReader label="Escuchar transcripción original" sections={[{title:"Transcripción original del campo",lines:[original]}]}/></>}<p className="care-note">La revisión guardada muestra la corrección humana final. La propuesta original no la reemplaza.</p></details>
  })}</div>)}</details>
}
