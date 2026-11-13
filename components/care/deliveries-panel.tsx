"use client"
import { useCallback, useEffect, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { careDeliveriesSchema, deliveryLabel, deliveryReceiptSchema, type Delivery, type CareDeliveryCommand } from "@/lib/care/deliveries"
import { formatDateTime } from "@/lib/i18n/format"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { useCareIO, CareRequestError } from "./use-care-io"
import { CareReader, CareMessageAudio } from "./care-reader"
import { timestamp } from "./instruction-summary"
import Link from "next/link"
import { ClipboardList, FileText, Stethoscope } from "lucide-react"
import type { CircleItem } from "@/lib/care/quick-items"
import { lugarDe } from "@/lib/care/personal"
const LOAD_FAILED = "panel.loadFailed"
// «Lo último del médico» (mockup 16): la entrega más reciente, sus indicaciones con estado y la revisión
// para incorporarlas al cuidado (CU-07). Sin entregas, la última consulta cargada como turno.
export function CareDeliveries({patient,enabled,onDenied,onIncorporated,turnos,simple=false,summaryHref}:{patient:CarePatientSummary;enabled:boolean;onDenied:()=>void;onIncorporated:()=>void;turnos?:CircleItem[]|null;simple?:boolean;summaryHref?:string}) {
  const t=useTranslations("careDeliveries"),tw=useTranslations("careWellbeing"),locale=useLocale(),label=(field:Delivery["items"][number]["field"])=>deliveryLabel(t,field)
  const io=useCareIO(`/api/care/circles/${patient.circleId}/deliveries`,enabled,onDenied)
  const [items,setItems]=useState<Delivery[]|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("")
  const [review,setReview]=useState<Delivery|null>(null),[selected,setSelected]=useState<string[]>([]),[pending,setPending]=useState<CareDeliveryCommand|null>(null),[busy,setBusy]=useState(false),[rejected,setRejected]=useState(false)
  // La falla de lectura se guarda como su clave y se traduce al mostrarla: el callback no depende del traductor.
  const load=useCallback(async()=>{try{const d=careDeliveriesSchema.parse(await io());setItems(d.deliveries)}catch{setError(LOAD_FAILED)}},[io,setError])
  const errorText=error===LOAD_FAILED?t(LOAD_FAILED):error
  useEffect(()=>{if(!enabled)return;const t=setTimeout(()=>void load(),0),timer=setInterval(()=>void load(),15000);return()=>{clearTimeout(t);clearInterval(timer)}},[enabled,load])
  async function save(command:CareDeliveryCommand,check=false){
    setPending(command);setBusy(true);setRejected(false);setError("");setNotice("")
    try{
      let raw=await io(check?`?operation=${command.operationId}`:"",check?undefined:command)
      if(raw.pending)raw=await io("",command)
      const receipt=deliveryReceiptSchema.parse(raw)
      setPending(null);setReview(null);setSelected([]);setNotice(t(receipt.already?"panel.alreadyIncorporated":"panel.incorporated"))
      await load();onIncorporated()
    }catch(e){setRejected(e instanceof CareRequestError && [400,409].includes(e.status));setError(e instanceof Error?e.message:t("panel.incorporationUnverified"))}
    finally{setBusy(false)}
  }
  const content=<div className="space-y-4">
    <p className="text-[0.9375rem] text-care-muted">{patient.name} · {lugarDe(patient,tw)}</p>
    {review&&<>
      <p>{t.rich("panel.publishedBy",{name:review.professional.name,revision:review.revision,strong:(c)=><strong className="font-medium">{c}</strong>})}</p>
      <p className="text-[0.9375rem] text-care-muted">{t("panel.reviewDates",{confirmed:timestamp(review.confirmedAt,locale),published:timestamp(review.publishedAt,locale)})}</p>
      <p className="text-[0.9375rem] text-care-muted">{t("panel.reviewHint")}</p>
      <ul className="space-y-3">{review.items.map(item=><li key={item.id} className="rounded-2xl border border-care-line p-4">
        <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={selected.includes(item.id)} disabled={busy||!!pending||!!item.incorporation||item.status.state!=="available"} onChange={e=>setSelected(s=>e.target.checked?[...s,item.id]:s.filter(x=>x!==item.id))}/><span className="font-medium">{label(item.field)}</span></label>
        <p className="care-literal mt-2">{item.text??t("panel.withdrawnBeforeIncorporation")}</p>
        {item.text&&<CareReader label={t("panel.listen",{label:label(item.field)})} sections={[{title:label(item.field),lines:[item.text]}]}/>}
        <p className="mt-2 text-[0.9375rem] text-care-muted">{item.incorporation?t("panel.alreadyBy",{name:item.incorporation.author.name,at:timestamp(item.incorporation.author.at,locale)}):t("panel.itemState",{state:item.status.state})}</p>
      </li>)}</ul>
    </>}
    {error&&<p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{errorText}</p>}
    <div className="flex flex-col gap-2">
      {pending?<button type="button" className="cuidado-btn w-full" disabled={!enabled||busy} onClick={()=>void save(pending,true)}>{t("panel.retry")}</button>:<button type="button" className="cuidado-btn w-full" disabled={!enabled||busy||!selected.length} onClick={()=>void save({action:"incorporate",operationId:crypto.randomUUID(),items:selected,reviewed:true})}>{t("panel.confirm")}</button>}
      {rejected&&<button type="button" className="cuidado-btn-outline w-full" onClick={()=>{setPending(null);setReview(null);setSelected([]);setError("");setRejected(false);void load()}}>{t("panel.discardAndReload")}</button>}
      <button type="button" className="cuidado-btn-outline w-full" disabled={busy} onClick={()=>{setReview(null);setSelected([])}}>{t("panel.closeReview")}</button>
    </div>
  </div>
  const long:Intl.DateTimeFormatOptions={day:"numeric",month:"long",year:"numeric"}
  const date=(v:string)=>formatDateTime(locale,v,long)
  const state=(i:Delivery["items"][number])=>t("panel.rowState",{state:i.status.state==="available"?(i.incorporation?"incorporated":"pending"):i.status.state})
  const itemRow=(i:Delivery["items"][number])=><li className="py-3" key={i.id}>
    <p className="care-literal">{i.text??label(i.field)}</p>
    <p className="text-[0.9375rem] text-care-muted">{label(i.field)} · {state(i)}</p>
  </li>
  const [latest,...older]=items??[]
  // Sin entregas del médico, la última consulta cargada como turno (con lo que se anotó que indicó).
  const hoy=new Date().toLocaleDateString("en-CA"),str=(v:unknown)=>typeof v==="string"?v:"",dmy=(v:string)=>v?formatDateTime(locale,new Date(v+"T12:00:00"),long):t("panel.noDate")
  const ts=[...(turnos??[])].filter(t=>str(t.data.fecha)&&str(t.data.fecha)<hoy).sort((a,b)=>str(b.data.fecha).localeCompare(str(a.data.fecha)))
  // Separa por «;», saltos de línea o «, »/«. » (no rompe «0,5 mg»).
  const split=(t:string)=>t.split(/(?:[;\n]|,\s|\.\s)+/).map(x=>x.trim()).filter(Boolean)
  const pendingItems=(d:Delivery)=>d.items.some(i=>!i.incorporation&&i.status.state==="available")
  const reviewButton=(d:Delivery)=>pendingItems(d)&&<button type="button" className="cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]" disabled={!enabled||busy||!!pending} onClick={()=>{setReview(d);setSelected([]);setError("")}}>{t("panel.review")}</button>
  return <section className="cuidado-card p-5" id="resumen-medico-card" aria-labelledby="ultimo-medico">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="ultimo-medico" className="flex items-center gap-2 text-[1.0625rem] font-medium"><Stethoscope className="h-5 w-5 text-care-purple-ink" aria-hidden="true"/>{t(simple?"panel.titleSimple":"panel.title")}</h2></div>
    <CareMessageAudio text={notice||errorText}/>
    {notice&&<p role="status" className="mt-3 rounded-2xl bg-care-green-soft p-3 text-[0.9375rem]">{notice}</p>}
    {!review&&error&&<div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4 text-[0.9375rem]"><p className="min-w-0 flex-1">{errorText}</p><button type="button" className="cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]" onClick={()=>{setError("");void load()}}>{t("panel.tryAgain")}</button></div>}
    {!items&&!error&&<div className="cuidado-skel mt-3 h-12" aria-hidden="true"/>}
    {latest&&<>
      <p className="mt-3 font-medium">{latest.professional.name}</p>
      <p className="text-care-muted">{t("panel.visitOn",{date:date(latest.encounterAt)})}</p>
      <div className="mt-2 flex flex-wrap gap-2"><span className="cuidado-tag bg-care-purple-soft text-care-purple-ink"><Stethoscope className="h-3.5 w-3.5" aria-hidden="true"/>{t("panel.fromDoctor")}</span><span className="cuidado-tag bg-care-bg2 text-care-ink">{t("panel.instructionCount",{count:latest.items.length})}</span>{pendingItems(latest)&&<span className="cuidado-tag bg-care-amber-soft text-care-amber-ink">{t("panel.notIncorporated")}</span>}</div>
      <details className="mt-4"><summary className="cuidado-btn-outline min-h-11 w-fit list-none px-4 text-[0.9375rem]"><FileText className="h-5 w-5" aria-hidden="true"/>{t("panel.viewDelivery")}</summary>
        {latest.items.length?<ul className="mt-2 divide-y divide-care-line">{latest.items.map(itemRow)}</ul>:<p className="mt-2 text-care-muted">{t("panel.noInstructions")}</p>}
        <p className="mt-2 text-[0.9375rem] text-care-muted">{t("panel.provenance",{name:latest.professional.name,revision:latest.revision,encounter:timestamp(latest.encounterAt,locale),confirmed:timestamp(latest.confirmedAt,locale),published:timestamp(latest.publishedAt,locale)})}</p>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">{reviewButton(latest)}{summaryHref&&!simple&&<Link href={summaryHref} className="cuidado-btn-ghost text-[0.9375rem]"><ClipboardList className="h-5 w-5" aria-hidden="true"/>{t("panel.prepareSummary")}</Link>}</div>
    </>}
    {items&&!latest&&ts.length>0&&<>
      <p className="mt-3 font-medium">{str(ts[0].data.medico)||t("panel.visit")}{ts[0].data.especialidad?` · ${str(ts[0].data.especialidad)}`:""}</p>
      <p className="text-care-muted">{t("panel.familyVisitOn",{date:dmy(str(ts[0].data.fecha))})}</p>
      {str(ts[0].data.indicaciones)?<ul className="mt-2 divide-y divide-care-line">{split(str(ts[0].data.indicaciones)).map((x,i)=><li key={i} className="py-2"><p>{x}</p><p className="text-[0.9375rem] text-care-muted">{t("panel.notedFromAppointment")}</p></li>)}</ul>:<p className="mt-2 text-[0.9375rem] text-care-muted">{t("panel.noNotedInstructions")}</p>}
      {summaryHref&&!simple&&<Link href={summaryHref} className="cuidado-btn-ghost -ml-3 mt-2 text-[0.9375rem]"><ClipboardList className="h-5 w-5" aria-hidden="true"/>{t("panel.prepareSummary")}</Link>}
    </>}
    {items&&!latest&&ts.length===0&&<>
      <p className="mt-2 text-care-muted">{t("panel.empty")}</p>
      {summaryHref&&!simple&&<Link href={summaryHref} className="cuidado-btn-ghost -ml-3 mt-2 text-[0.9375rem]"><ClipboardList className="h-5 w-5" aria-hidden="true"/>{t("panel.prepareSummary")}</Link>}
    </>}
    {older.length>0&&<details className="mt-4 border-t border-care-line pt-3"><summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("panel.earlier",{count:older.length})}</summary>
      <ul className="space-y-3">{older.map(d=><li key={d.id} className="rounded-2xl bg-care-bg2 p-4"><p className="font-medium">{d.professional.name} · {date(d.encounterAt)}</p>{d.items.length?<ul className="divide-y divide-care-line">{d.items.map(itemRow)}</ul>:<p className="text-[0.9375rem] text-care-muted">{t("panel.noRecordedInstructions")}</p>}<div className="mt-2">{reviewButton(d)}</div></li>)}</ul>
    </details>}
    {pending&&!review&&<button type="button" className="cuidado-btn mt-3 w-full" disabled={!enabled||busy} onClick={()=>void save(pending,true)}>{t("panel.checkPending")}</button>}
    {pending&&!review&&rejected&&<button type="button" className="cuidado-btn-outline mt-2 w-full" onClick={()=>{setPending(null);setSelected([]);setError("");setRejected(false);void load()}}>{t("panel.discard")}</button>}
    <Dialog open={!!review&&enabled} onOpenChange={open=>{if(!open&&!busy)setReview(null)}}><DialogContent className="cuidado-dialog max-h-[calc(100dvh-2rem)] overflow-y-auto"><DialogTitle>{t("panel.dialogTitle")}</DialogTitle><DialogDescription>{t("panel.dialogDescription",{name:patient.name})}</DialogDescription>{content}</DialogContent></Dialog>
  </section>
}
