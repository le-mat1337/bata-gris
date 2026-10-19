"use client"
import { useCallback, useEffect, useState } from "react"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { careDeliveriesSchema, deliveryLabels, deliveryReceiptSchema, type Delivery, type CareDeliveryCommand } from "@/lib/care/deliveries"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { useCareIO, CareRequestError } from "./use-care-io"
import { CareReader, CareMessageAudio } from "./care-reader"
import { timestamp } from "./instruction-summary"
import { css } from "./proto/css"
import type { CircleItem } from "@/lib/care/quick-items"
export function CareDeliveries({patient,enabled,onDenied,onIncorporated,onAddIndication,turnos}:{patient:CarePatientSummary;enabled:boolean;onDenied:()=>void;onIncorporated:()=>void;onAddIndication?:()=>void;turnos?:CircleItem[]|null}) {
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
  // renderResumenMedico (8704): rótulo «última consulta», tarjeta rosa y consultas anteriores plegables.
  const date=(v:string)=>new Date(v).toLocaleDateString("es-AR",{day:"2-digit",month:"2-digit",year:"numeric"})
  const state=(i:Delivery["items"][number])=>i.status.state==="withdrawn"?"Retirada por el médico":i.status.state==="replaced"?"Reemplazada · hay una versión nueva":i.incorporation?"Incorporada al cuidado":"Indicación médica · tocá revisar para incorporarla"
  const itemRow=(i:Delivery["items"][number])=><div className="li" key={i.id}>
    <div className="li-ico" style={css(`background:${i.incorporation?"rgba(60,180,100,.18)":"var(--rose-l)"}`)} aria-hidden="true">{i.incorporation?"✓":i.field==="followUp"?"📅":i.field==="alarms"?"⚠️":"📋"}</div>
    <div className="li-body"><div className="li-title care-literal" style={css("margin:0")}>{i.text??deliveryLabels[i.field]}</div><div className="li-sub">{deliveryLabels[i.field]} · {state(i)}</div></div>
  </div>
  const [latest,...older]=items??[]
  // Sin entregas del médico, renderResumenMedico (8704) arma «Última consulta» con los turnos cargados.
  const hoy=new Date().toLocaleDateString("en-CA"),str=(v:unknown)=>typeof v==="string"?v:"",dmy=(v:string)=>v?v.split("-").reverse().join("/"):"sin fecha"
  const ts=[...(turnos??[])].sort((a,b)=>b.creator.at.localeCompare(a.creator.at))
  const proxima=[...(turnos??[])].filter(t=>str(t.data.fecha)>=hoy&&str(t.data.fecha)).sort((a,b)=>str(a.data.fecha).localeCompare(str(b.data.fecha)))[0]
  const proximaRow=proxima&&<div className="li"><div className="li-ico" style={css("background:rgba(184,131,42,.15)")} aria-hidden="true">📅</div><div className="li-body"><div className="li-title">Próxima cita</div><div className="li-sub">{str(proxima.data.medico)||"Médico"} · {dmy(str(proxima.data.fecha))}{proxima.data.hora?` · ${str(proxima.data.hora)}hs`:""}</div></div></div>
  // Separa por «;», saltos de línea o «, »/«. » (no rompe «0,5 mg»).
  const split=(t:string)=>t.split(/(?:[;\n]|,\s|\.\s)+/).map(x=>x.trim()).filter(Boolean)
  const turnoItems=(t:CircleItem)=>split(str(t.data.indicaciones)).map((x,i)=><div className="li" key={i}><div className="li-ico" style={css("background:var(--rose-l)")} aria-hidden="true">📋</div><div className="li-body"><div className="li-title">{x}</div><div className="li-sub">Indicación médica</div></div></div>)
  return <>
    <div className="slabel" id="resumen-medico-label">{items&&items.length?`últimas consultas · ${items.length} registrada${items.length>1?"s":""}`:ts.length?`últimas consultas · ${ts.length} registrada${ts.length>1?"s":""}`:"última consulta"}</div>
    <div id="resumen-medico-card" aria-label="Resumen del médico">
      <CareMessageAudio text={notice||error}/>
      {notice&&<div className="abar a-green" role="status" style={css("margin-bottom:8px")}><div><div className="as">{notice}</div></div></div>}
      {!review&&error&&<div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}><div><div className="as">{error} <button type="button" onClick={()=>{setError("");void load()}} style={css("background:none;border:none;color:var(--rose-t);text-decoration:underline;cursor:pointer")}>reintentar</button></div></div></div>}
      {items&&!latest&&ts.length>0&&<><div className="card c-rose">
        <div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px")}><span style={css("font-size:1rem;font-weight:500;color:var(--rose-t)")}>Última consulta</span><span className="pill-r">{str(ts[0].data.medico)||"consulta"} · {dmy(str(ts[0].data.fecha))}</span></div>
        {turnoItems(ts[0])}{!str(ts[0].data.indicaciones)&&!proximaRow&&<div style={css("font-size:0.8125rem;color:var(--muted)")}>Sin indicaciones en esta consulta.</div>}{proximaRow}
      </div>
      {ts.slice(1,3).map(t=><details key={t.id} style={css("background:rgba(20,15,35,.03);border:1px solid rgba(20,15,35,.07);border-radius:8px;margin-top:8px;overflow:hidden")}>
        <summary style={css("padding:10px 12px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;list-style:none")}><div><span style={css("font-size:0.9375rem;font-weight:500;color:rgba(20,15,35,.55)")}>{str(t.data.medico)||"Consulta"}</span><span style={css("font-size:0.75rem;color:var(--muted);margin-left:8px")}>{dmy(str(t.data.fecha))}</span></div><span style={css("font-size:0.75rem;color:var(--muted)")}>ver ▾</span></summary>
        <div style={css("padding:0 4px 8px")}>{str(t.data.indicaciones)?turnoItems(t):<div style={css("padding:8px 12px;font-size:0.8125rem;color:var(--muted)")}>Sin indicaciones registradas</div>}</div>
      </details>)}</>}
      {items&&!latest&&ts.length===0&&<div className="card c-rose"><div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:10px")}><span style={css("font-size:1rem;font-weight:500;color:var(--rose-t)")}>Resumen del médico</span></div><div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:10px")}>Todavía no hay consultas compartidas. Cuando el médico comparta las indicaciones de una consulta, van a aparecer acá.</div><a className="btn b-out" href="#acc-indicaciones" onClick={onAddIndication} style={css("padding:9px;font-size:0.8125rem;display:block;text-align:center;text-decoration:none")}>+ agregar indicación</a></div>}
      {latest&&<div className="card c-rose">
        <div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px")}>
          <span style={css("font-size:1rem;font-weight:500;color:var(--rose-t)")}>Última consulta</span>
          <span className="pill-r">{latest.professional.name} · {date(latest.encounterAt)}</span>
        </div>
        {latest.items.length?latest.items.map(itemRow):<div style={css("font-size:0.8125rem;color:var(--muted)")}>Sin indicaciones en esta consulta.</div>}
        {proximaRow}
        {latest.items.some(i=>!i.incorporation&&i.status.state==="available")&&<button type="button" className="btn b-out" disabled={!enabled||busy||!!pending} onClick={()=>{setReview(latest);setSelected([]);setError("")}} style={css("padding:9px;font-size:0.8125rem;margin-top:10px")}>Revisar e incorporar al cuidado</button>}
        <details style={css("margin-top:8px;font-size:0.75rem;color:var(--muted)")}><summary style={css("cursor:pointer;color:var(--muted2)")}>ver detalle</summary><div style={css("margin-top:6px;line-height:1.5")}>Publicó {latest.professional.name} · revisión {latest.revision}<br/>Encuentro: {timestamp(latest.encounterAt)} · Confirmación: {timestamp(latest.confirmedAt)} · Publicación: {timestamp(latest.publishedAt)}<br/>La publicación no acredita lectura ni cumplimiento.</div></details>
      </div>}
      {older.map(d=><details key={d.id} style={css("background:rgba(20,15,35,.03);border:1px solid rgba(20,15,35,.07);border-radius:8px;margin-top:8px;overflow:hidden")}>
        <summary style={css("padding:10px 12px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;list-style:none")}><div><span style={css("font-size:0.9375rem;font-weight:500;color:rgba(20,15,35,.55)")}>{d.professional.name}</span><span style={css("font-size:0.75rem;color:var(--muted);margin-left:8px")}>{date(d.encounterAt)}</span></div><span style={css("font-size:0.75rem;color:var(--muted)")}>ver ▾</span></summary>
        <div style={css("padding:0 4px 8px")}>{d.items.length?d.items.map(itemRow):<div style={css("padding:8px 12px;font-size:0.8125rem;color:var(--muted)")}>Sin indicaciones registradas</div>}
          {d.items.some(i=>!i.incorporation&&i.status.state==="available")&&<button type="button" className="btn b-out" disabled={!enabled||busy||!!pending} onClick={()=>{setReview(d);setSelected([]);setError("")}} style={css("padding:9px;font-size:0.8125rem;margin-top:8px")}>Revisar e incorporar al cuidado</button>}
        </div>
      </details>)}
      {pending&&!review&&<button type="button" className="btn b-grad" style={css("font-size:0.9375rem;margin-top:8px")} disabled={!enabled||busy} onClick={()=>void save(pending,true)}>Comprobar incorporación pendiente</button>}
      {pending&&!review&&rejected&&<button type="button" className="btn b-out" style={css("font-size:0.9375rem")} onClick={()=>{setPending(null);setSelected([]);setError("");setRejected(false);void load()}}>Descartar selección</button>}
      <Dialog open={!!review&&enabled} onOpenChange={open=>{if(!open&&!busy)setReview(null)}}><DialogContent className="care-dialog care-delivery-dialog"><DialogTitle>Revisar e incorporar indicaciones</DialogTitle><DialogDescription>Selección compartida para el cuidado de {patient.name}.</DialogDescription>{content}</DialogContent></Dialog>
    </div>
  </>
}
