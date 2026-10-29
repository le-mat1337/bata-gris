"use client"
import { useCallback, useEffect, useState } from "react"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { careDeliveriesSchema, deliveryLabels, deliveryReceiptSchema, type Delivery, type CareDeliveryCommand } from "@/lib/care/deliveries"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { useCareIO, CareRequestError } from "./use-care-io"
import { CareReader, CareMessageAudio } from "./care-reader"
import { timestamp } from "./instruction-summary"
import Link from "next/link"
import { ClipboardList, FileText, Stethoscope } from "lucide-react"
import type { CircleItem } from "@/lib/care/quick-items"
import { lugarDe } from "@/lib/care/personal"
// «Lo último del médico» (mockup 16): la entrega más reciente, sus indicaciones con estado y la revisión
// para incorporarlas al cuidado (CU-07). Sin entregas, la última consulta cargada como turno.
export function CareDeliveries({patient,enabled,onDenied,onIncorporated,turnos,simple=false,summaryHref}:{patient:CarePatientSummary;enabled:boolean;onDenied:()=>void;onIncorporated:()=>void;turnos?:CircleItem[]|null;simple?:boolean;summaryHref?:string}) {
  const io=useCareIO(`/api/care/circles/${patient.circleId}/deliveries`,enabled,onDenied)
  const [items,setItems]=useState<Delivery[]|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("")
  const [review,setReview]=useState<Delivery|null>(null),[selected,setSelected]=useState<string[]>([]),[pending,setPending]=useState<CareDeliveryCommand|null>(null),[busy,setBusy]=useState(false),[rejected,setRejected]=useState(false)
  const load=useCallback(async()=>{try{const d=careDeliveriesSchema.parse(await io());setItems(d.deliveries)}catch{setError("No pudimos consultar las entregas. Reintentá.")}},[io])
  useEffect(()=>{if(!enabled)return;const t=setTimeout(()=>void load(),0),timer=setInterval(()=>void load(),15000);return()=>{clearTimeout(t);clearInterval(timer)}},[enabled,load])
  async function save(command:CareDeliveryCommand,check=false){
    setPending(command);setBusy(true);setRejected(false);setError("");setNotice("")
    try{
      let raw=await io(check?`?operation=${command.operationId}`:"",check?undefined:command)
      if(raw.pending)raw=await io("",command)
      const receipt=deliveryReceiptSchema.parse(raw)
      setPending(null);setReview(null);setSelected([]);setNotice(receipt.already?"La selección ya estaba incorporada. Se conserva una sola incorporación compartida.":"Incorporación confirmada. Podés organizarla en Seguimiento cotidiano, después de revisar la pauta.")
      await load();onIncorporated()
    }catch(e){setRejected(e instanceof CareRequestError && [400,409].includes(e.status));setError(e instanceof Error?e.message:"No pudimos comprobar la incorporación.")}
    finally{setBusy(false)}
  }
  const content=<div className="space-y-4">
    <p className="text-[0.9375rem] text-care-muted">{patient.name} · {lugarDe(patient)}</p>
    {review&&<>
      <p>Publicó <strong className="font-medium">{review.professional.name}</strong> · revisión {review.revision}</p>
      <p className="text-[0.9375rem] text-care-muted">Confirmación: {timestamp(review.confirmedAt)} · Publicación: {timestamp(review.publishedAt)}</p>
      <p className="text-[0.9375rem] text-care-muted">Revisá los textos completos. Incorporar conserva el original; la organización y los resultados requieren acciones separadas.</p>
      <ul className="space-y-3">{review.items.map(item=><li key={item.id} className="rounded-2xl border border-care-line p-4">
        <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={selected.includes(item.id)} disabled={busy||!!pending||!!item.incorporation||item.status.state!=="available"} onChange={e=>setSelected(s=>e.target.checked?[...s,item.id]:s.filter(x=>x!==item.id))}/><span className="font-medium">{deliveryLabels[item.field]}</span></label>
        <p className="care-literal mt-2">{item.text??"Contenido retirado antes de incorporar."}</p>
        {item.text&&<CareReader label={`Escuchar ${deliveryLabels[item.field]}`} sections={[{title:deliveryLabels[item.field],lines:[item.text]}]}/>}
        <p className="mt-2 text-[0.9375rem] text-care-muted">{item.incorporation?`Ya incorporado por ${item.incorporation.author.name} · ${timestamp(item.incorporation.author.at)}`:item.status.state==="available"?"Pendiente de incorporar":item.status.state==="replaced"?"Fuente reemplazada":"Publicación retirada"}</p>
      </li>)}</ul>
    </>}
    {error&&<p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{error}</p>}
    <div className="flex flex-col gap-2">
      {pending?<button type="button" className="cuidado-btn w-full" disabled={!enabled||busy} onClick={()=>void save(pending,true)}>Comprobar / reintentar la misma incorporación</button>:<button type="button" className="cuidado-btn w-full" disabled={!enabled||busy||!selected.length} onClick={()=>void save({action:"incorporate",operationId:crypto.randomUUID(),items:selected,reviewed:true})}>Confirmar incorporación de la selección</button>}
      {rejected&&<button type="button" className="cuidado-btn-outline w-full" onClick={()=>{setPending(null);setReview(null);setSelected([]);setError("");setRejected(false);void load()}}>Descartar selección y consultar entregas</button>}
      <button type="button" className="cuidado-btn-outline w-full" disabled={busy} onClick={()=>{setReview(null);setSelected([])}}>Cerrar revisión</button>
    </div>
  </div>
  const date=(v:string)=>new Date(v).toLocaleDateString("es-AR",{day:"numeric",month:"long",year:"numeric"})
  const state=(i:Delivery["items"][number])=>i.status.state==="withdrawn"?"Retirada por el médico":i.status.state==="replaced"?"Reemplazada · hay una versión nueva":i.incorporation?"Incorporada al cuidado":"Pendiente de incorporar al cuidado"
  const itemRow=(i:Delivery["items"][number])=><li className="py-3" key={i.id}>
    <p className="care-literal">{i.text??deliveryLabels[i.field]}</p>
    <p className="text-[0.9375rem] text-care-muted">{deliveryLabels[i.field]} · {state(i)}</p>
  </li>
  const [latest,...older]=items??[]
  // Sin entregas del médico, la última consulta cargada como turno (con lo que se anotó que indicó).
  const hoy=new Date().toLocaleDateString("en-CA"),str=(v:unknown)=>typeof v==="string"?v:"",dmy=(v:string)=>v?new Date(v+"T12:00:00").toLocaleDateString("es-AR",{day:"numeric",month:"long",year:"numeric"}):"sin fecha"
  const ts=[...(turnos??[])].filter(t=>str(t.data.fecha)&&str(t.data.fecha)<hoy).sort((a,b)=>str(b.data.fecha).localeCompare(str(a.data.fecha)))
  // Separa por «;», saltos de línea o «, »/«. » (no rompe «0,5 mg»).
  const split=(t:string)=>t.split(/(?:[;\n]|,\s|\.\s)+/).map(x=>x.trim()).filter(Boolean)
  const pendingItems=(d:Delivery)=>d.items.some(i=>!i.incorporation&&i.status.state==="available")
  const reviewButton=(d:Delivery)=>pendingItems(d)&&<button type="button" className="cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]" disabled={!enabled||busy||!!pending} onClick={()=>{setReview(d);setSelected([]);setError("")}}>Revisar e incorporar al cuidado</button>
  return <section className="cuidado-card p-5" id="resumen-medico-card" aria-labelledby="ultimo-medico">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="ultimo-medico" className="flex items-center gap-2 text-[1.0625rem] font-medium"><Stethoscope className="h-5 w-5 text-care-purple-ink" aria-hidden="true"/>{simple?"Lo que te dejó tu médico":"Lo último del médico"}</h2></div>
    <CareMessageAudio text={notice||error}/>
    {notice&&<p role="status" className="mt-3 rounded-2xl bg-care-green-soft p-3 text-[0.9375rem]">{notice}</p>}
    {!review&&error&&<div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4 text-[0.9375rem]"><p className="min-w-0 flex-1">{error}</p><button type="button" className="cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]" onClick={()=>{setError("");void load()}}>Reintentar</button></div>}
    {!items&&!error&&<div className="cuidado-skel mt-3 h-12" aria-hidden="true"/>}
    {latest&&<>
      <p className="mt-3 font-medium">{latest.professional.name}</p>
      <p className="text-care-muted">Consulta del {date(latest.encounterAt)}</p>
      <div className="mt-2 flex flex-wrap gap-2"><span className="cuidado-tag bg-care-purple-soft text-care-purple-ink"><Stethoscope className="h-3.5 w-3.5" aria-hidden="true"/>Del médico</span><span className="cuidado-tag bg-care-bg2 text-care-ink">{latest.items.length} {latest.items.length===1?"indicación":"indicaciones"}</span>{pendingItems(latest)&&<span className="cuidado-tag bg-care-amber-soft text-care-amber-ink">sin incorporar</span>}</div>
      <details className="mt-4"><summary className="cuidado-btn-outline min-h-11 w-fit list-none px-4 text-[0.9375rem]"><FileText className="h-5 w-5" aria-hidden="true"/>Ver la entrega</summary>
        {latest.items.length?<ul className="mt-2 divide-y divide-care-line">{latest.items.map(itemRow)}</ul>:<p className="mt-2 text-care-muted">Sin indicaciones en esta consulta.</p>}
        <p className="mt-2 text-[0.9375rem] text-care-muted">Publicó {latest.professional.name} · revisión {latest.revision}. Encuentro: {timestamp(latest.encounterAt)} · Confirmación: {timestamp(latest.confirmedAt)} · Publicación: {timestamp(latest.publishedAt)}. La publicación no acredita lectura ni cumplimiento.</p>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">{reviewButton(latest)}{summaryHref&&!simple&&<Link href={summaryHref} className="cuidado-btn-ghost text-[0.9375rem]"><ClipboardList className="h-5 w-5" aria-hidden="true"/>Preparar resumen para la consulta</Link>}</div>
    </>}
    {items&&!latest&&ts.length>0&&<>
      <p className="mt-3 font-medium">{str(ts[0].data.medico)||"Consulta"}{ts[0].data.especialidad?` · ${str(ts[0].data.especialidad)}`:""}</p>
      <p className="text-care-muted">Consulta del {dmy(str(ts[0].data.fecha))} · cargada por la familia</p>
      {str(ts[0].data.indicaciones)?<ul className="mt-2 divide-y divide-care-line">{split(str(ts[0].data.indicaciones)).map((x,i)=><li key={i} className="py-2"><p>{x}</p><p className="text-[0.9375rem] text-care-muted">Anotado como indicación del turno</p></li>)}</ul>:<p className="mt-2 text-[0.9375rem] text-care-muted">Sin indicaciones anotadas en esta consulta.</p>}
      {summaryHref&&!simple&&<Link href={summaryHref} className="cuidado-btn-ghost -ml-3 mt-2 text-[0.9375rem]"><ClipboardList className="h-5 w-5" aria-hidden="true"/>Preparar resumen para la consulta</Link>}
    </>}
    {items&&!latest&&ts.length===0&&<>
      <p className="mt-2 text-care-muted">Todavía no hay consultas compartidas. Cuando el médico comparta las indicaciones de una consulta, van a aparecer acá.</p>
      {summaryHref&&!simple&&<Link href={summaryHref} className="cuidado-btn-ghost -ml-3 mt-2 text-[0.9375rem]"><ClipboardList className="h-5 w-5" aria-hidden="true"/>Preparar resumen para la consulta</Link>}
    </>}
    {older.length>0&&<details className="mt-4 border-t border-care-line pt-3"><summary className="flex min-h-11 cursor-pointer items-center font-medium">Consultas anteriores ({older.length})</summary>
      <ul className="space-y-3">{older.map(d=><li key={d.id} className="rounded-2xl bg-care-bg2 p-4"><p className="font-medium">{d.professional.name} · {date(d.encounterAt)}</p>{d.items.length?<ul className="divide-y divide-care-line">{d.items.map(itemRow)}</ul>:<p className="text-[0.9375rem] text-care-muted">Sin indicaciones registradas</p>}<div className="mt-2">{reviewButton(d)}</div></li>)}</ul>
    </details>}
    {pending&&!review&&<button type="button" className="cuidado-btn mt-3 w-full" disabled={!enabled||busy} onClick={()=>void save(pending,true)}>Comprobar incorporación pendiente</button>}
    {pending&&!review&&rejected&&<button type="button" className="cuidado-btn-outline mt-2 w-full" onClick={()=>{setPending(null);setSelected([]);setError("");setRejected(false);void load()}}>Descartar selección</button>}
    <Dialog open={!!review&&enabled} onOpenChange={open=>{if(!open&&!busy)setReview(null)}}><DialogContent className="cuidado-dialog max-h-[calc(100dvh-2rem)] overflow-y-auto"><DialogTitle>Revisar e incorporar indicaciones</DialogTitle><DialogDescription>Selección compartida para el cuidado de {patient.name}.</DialogDescription>{content}</DialogContent></Dialog>
  </section>
}
