"use client"
import { useCallback, useEffect, useState } from "react"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { careDeliveriesSchema, deliveryLabels, deliveryReceiptSchema, type Delivery, type CareDeliveryCommand } from "@/lib/care/deliveries"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { useCareIO, CareRequestError } from "./use-care-io"
import { CareReader, CareMessageAudio } from "./care-reader"
import { timestamp } from "./instruction-summary"
export function CareDeliveries({patient,enabled,onDenied,onIncorporated}:{patient:CarePatientSummary;enabled:boolean;onDenied:()=>void;onIncorporated:()=>void}) {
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
  const content=<>
    <p className="care-note">{patient.name} · {patient.hospitalName}</p>
    {review&&<>
      <p>Publicó {review.professional.name} · revisión {review.revision}</p>
      <p className="care-note">Confirmación: {timestamp(review.confirmedAt)} · Publicación: {timestamp(review.publishedAt)}</p>
      <p className="care-note">Revisá los textos completos. Incorporar conserva el original; la organización y los resultados requieren acciones separadas.</p>
      {review.items.map(item=><section key={item.id} className="care-card">
        <label className="care-delivery-select"><input type="checkbox" checked={selected.includes(item.id)} disabled={busy||!!pending||!!item.incorporation||item.status.state!=="available"} onChange={e=>setSelected(s=>e.target.checked?[...s,item.id]:s.filter(x=>x!==item.id))}/><strong>{deliveryLabels[item.field]}</strong></label>
        <p className="care-literal">{item.text??"Contenido retirado antes de incorporar."}</p>
        {item.text&&<CareReader label={`Escuchar ${deliveryLabels[item.field]}`} sections={[{title:deliveryLabels[item.field],lines:[item.text]}]}/>}
        <p className="care-note">{item.incorporation?`Ya incorporado por ${item.incorporation.author.name} · ${timestamp(item.incorporation.author.at)}`:item.status.state==="available"?"Pendiente de incorporar":item.status.state==="replaced"?"Fuente reemplazada":"Publicación retirada"}</p>
      </section>)}
    </>}
    {error&&<p role="alert" className="care-alert">{error}</p>}
    {pending?<button className="care-btn" disabled={!enabled||busy} onClick={()=>void save(pending,true)}>Comprobar / reintentar la misma incorporación</button>:<button className="care-btn" disabled={!enabled||busy||!selected.length} onClick={()=>void save({action:"incorporate",operationId:crypto.randomUUID(),items:selected,reviewed:true})}>Confirmar incorporación de la selección</button>}
    {rejected&&<button className="care-btn care-btn-secondary" onClick={()=>{setPending(null);setReview(null);setSelected([]);setError("");setRejected(false);void load()}}>Descartar selección y consultar entregas</button>}
    <button className="care-btn care-btn-secondary" disabled={busy} onClick={()=>{setReview(null);setSelected([])}}>Cerrar revisión</button>
  </>
  return <section id="entregas" className="care-deliveries" aria-label="Resumen del médico">
    <h2 className="care-label">Resumen del médico</h2>
    <p className="care-note">Textos publicados desde consultas confirmadas. La publicación no acredita lectura ni cumplimiento.</p>
    {notice&&<p role="status" className="care-alert care-enabled">{notice}</p>}
    <CareMessageAudio text={notice||error}/>
    {!review&&error&&<p role="alert" className="care-alert">{error}</p>}
    <button className="care-small-button" disabled={!enabled} onClick={()=>{setError("");void load()}}>Actualizar entregas</button>
    {items?.length===0&&<div className="care-card care-delivery-card"><h3>Sin publicaciones del profesional</h3><p className="care-note">Una consulta confirmada aparece aquí cuando su autor publica una selección para este cuidado.</p></div>}
    {items?.map((d,index)=><details key={d.id} className="care-card care-delivery-card" open={index===0}>
      <summary>{index===0?"Última entrega":"Entrega anterior"} · {d.professional.name} · revisión {d.revision}</summary>
      <p className="care-note">Encuentro registrado: {timestamp(d.encounterAt)}<br/>Confirmación: {timestamp(d.confirmedAt)}<br/>Publicación: {timestamp(d.publishedAt)}</p>
      {d.items.map(i=><div key={i.id} className="care-delivery-item"><strong>{deliveryLabels[i.field]}</strong><p className="care-note">{i.status.state==="withdrawn"?"Retirada":i.status.state==="replaced"?"Reemplazada · nueva versión disponible":i.incorporation?"Incorporada al cuidado":"Nueva · pendiente de incorporar"}</p>{i.status.state!=="available"&&<p className="care-note">Automatización detenida. No es una orden de suspender el tratamiento.</p>}</div>)}
      <button className="care-btn care-btn-secondary" disabled={!enabled||busy||!!pending} onClick={()=>{setReview(d);setSelected([]);setError("")}}>Revisar entrega</button>
      <p className="care-note care-delivery-reference">Referencia: {d.id} · consulta {d.consultationId}</p>
    </details>)}
    {pending&&!review&&<button className="care-btn" disabled={!enabled||busy} onClick={()=>void save(pending,true)}>Comprobar incorporación pendiente</button>}
    {pending&&!review&&rejected&&<button className="care-btn care-btn-secondary" onClick={()=>{setPending(null);setSelected([]);setError("");setRejected(false);void load()}}>Descartar selección y consultar entregas</button>}
    <Dialog open={!!review&&enabled} onOpenChange={open=>{if(!open&&!busy)setReview(null)}}><DialogContent className="care-dialog care-delivery-dialog"><DialogTitle>Revisar e incorporar indicaciones</DialogTitle><DialogDescription>Selección compartida para el cuidado de {patient.name}.</DialogDescription>{content}</DialogContent></Dialog>
  </section>
}
