"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { followListSchema, type Schedule } from "@/lib/care/follow-up"
import { reminderCopy, reminderReasons, reminderStates, type ReminderCommand, type ReminderOverview, type ReminderPreview, type ReminderRegister, type ReminderSelection } from "@/lib/care/reminders"
import { instructionLabel, InstructionSummary } from "./instruction-summary"
import { careDate } from "@/lib/care/datetime"
import { useCareIO, CareRequestError } from "./use-care-io"
import { CareMessageAudio, CareReader } from "./care-reader"
import { useCareAssistance } from "./assistance-provider"
import { applicationServerKey, deviceWorker, pushSupport, setLocalDevice, stopLocalDevice } from "./reminder-device"
import { withSystemPrompt } from "./system-prompt"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"

export function CareReminders({patient,enabled,onDenied}:{patient:CarePatientSummary;enabled:boolean;onDenied:()=>void}) {
  const assistance=useCareAssistance(),locale=assistance?.locale||"es-AR"
  const io=useCareIO(`/api/care/circles/${patient.circleId}/reminders`,enabled,onDenied)
  const follow=useCareIO(`/api/care/circles/${patient.circleId}/follow-up`,enabled,onDenied)
  const deviceIO=useCareIO("/api/care/devices",enabled,onDenied)
  const [data,setData]=useState<ReminderOverview|null>(null),[schedules,setSchedules]=useState<Schedule[]>([])
  const [selection,setSelection]=useState<ReminderSelection|null>(null),[preview,setPreview]=useState<ReminderPreview|null>(null)
  const [pending,setPending]=useState<ReminderCommand|null>(null),[registration,setRegistration]=useState<ReminderRegister|null>(null)
  const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[name,setName]=useState("")
  const [support,setSupport]=useState<string|null>(null),[permission,setPermission]=useState<NotificationPermission>("default"),[prepared,setPrepared]=useState(false),[native,setNative]=useState(false)
  const [selectionVersion,setSelectionVersion]=useState(0)
  const [prepareAttempt,setPrepareAttempt]=useState(0)
  const [reviewed,setReviewed]=useState(false),[open,setOpen]=useState(false)
  const live=useRef(true),allowed=useRef(enabled),generation=useRef(0),loadSequence=useRef(0),busyRef=useRef(false)
  useLayoutEffect(()=>{allowed.current=enabled;if(!enabled)generation.current++},[enabled])
  useEffect(()=>{live.current=true;return()=>{live.current=false}},[])
  const valid=(g:number)=>live.current&&allowed.current&&generation.current===g
  const load=useCallback(async()=>{
    const sequence=++loadSequence.current
    try {
      const initial:ReminderOverview=await io(),all=[...initial.jobs]
      let cursor=initial.next
      while(cursor){const page:ReminderOverview=await io(`?cursor=${cursor}`);all.push(...page.jobs);cursor=page.next}
      const ss:Schedule[]=[];cursor=null
      do{const page=followListSchema.parse(await follow(cursor?`?cursor=${cursor}`:""));ss.push(...page.schedules);cursor=page.next}while(cursor)
      if(!live.current || !allowed.current || sequence!==loadSequence.current)return
      setData({...initial,jobs:all});setSchedules(ss)
    }catch(e){if(live.current&&allowed.current&&sequence===loadSequence.current)setMessage((e as Error).message)}
  },[io,follow])
  useEffect(()=>{if(!enabled)return;const first=setTimeout(()=>void load(),0),timer=setInterval(()=>void load(),15000);return()=>{clearTimeout(first);clearInterval(timer)}},[enabled,load])
  useEffect(()=>{
    if(!enabled)return
    let current=true
    const problem=pushSupport()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Native capability is only available in the browser.
    setSupport(problem)
    if("Notification" in window)setPermission(Notification.permission)
    if(problem)return
    async function prepare(){
      try{
        await deviceIO("",{prepare:true},"PUT")
        const worker=await deviceWorker(true),sub=await worker?.pushManager.getSubscription()
        if(current){setPrepared(Boolean(worker?.active));setNative(Boolean(sub))}
      }catch{if(current)setMessage("No pudimos preparar este dispositivo. Reintentá con conexión.")}
    }
    void prepare()
    return()=>{current=false}
  },[enabled,deviceIO,prepareAttempt])
  useEffect(()=>{
    if(!enabled || !data)return
    void setLocalDevice(data.currentDevice && native && permission==="granted" ? data.currentDevice : null).catch(()=>{})
  },[enabled,data,native,permission])
  const current=data?.devices.find(d=>d.id===data.currentDevice&&d.enabled)
  const schedule=schedules.find(s=>s.id===selection?.scheduleId)
  function edit(id:string){
    const s=schedules.find(s=>s.id===id),p=data?.preferences.find(p=>p.scheduleId===id)
    if(!s){setSelection(null);setPreview(null);setReviewed(false);return}
    setSelection(p?{scheduleId:p.scheduleId,enabled:p.enabled,times:p.times,devices:p.devices.filter(id=>data?.devices.some(d=>d.id===id&&d.enabled))}:{scheduleId:id,enabled:true,times:s.config.slots.map(()=>null),devices:[]})
    setSelectionVersion(p?.version||0)
    setPreview(null);setReviewed(false);setMessage("")
  }
  async function command(c:ReminderCommand){
    if(!allowed.current||busyRef.current)return
    busyRef.current=true;setBusy(true);setPending(c);setMessage("")
    try{await io("",c);if(!live.current||!allowed.current)return;setPending(null);setOpen(false);setPreview(null);setSelection(null);setMessage(reminderCopy("saved",locale));await load()}
    catch(e){if(live.current&&allowed.current){if(e instanceof CareRequestError && [400,409,429].includes(e.status))setPending(null);setMessage(e instanceof CareRequestError?e.message:reminderCopy("uncertain",locale))}}
    finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  async function register(input:ReminderRegister){
    const g=generation.current
    setRegistration(input)
    const result=await deviceIO("",input)
    if(!valid(g))return
    const confirmed:ReminderOverview=await io()
    if(!valid(g))return
    if(confirmed.currentDevice!==result.deviceId || !confirmed.devices.some(d=>d.id===result.deviceId&&d.enabled))throw Error("El vínculo cambió. Volvé a comprobar este dispositivo.")
    await setLocalDevice(result.deviceId)
    if(!valid(g))return
    setRegistration(null);setData(confirmed);setNative(true);setMessage("Dispositivo vinculado y comprobado. Elegí y confirmá las organizaciones que querés recordar.")
  }
  async function activate(){
    if(!allowed.current||busyRef.current||!data?.ready||!prepared)return
    const g=generation.current
    busyRef.current=true;setBusy(true);setMessage("")
    try{
      if(registration){await register(registration);return}
      // Permission call remains in the explicit click gesture, before any network await.
      const granted=Notification.permission==="default"?await withSystemPrompt(()=>Notification.requestPermission()):Notification.permission
      if(!valid(g))return
      setPermission(granted)
      if(granted!=="granted"){setMessage(reminderCopy("denied",locale));return}
      const worker=await deviceWorker(true)
      if(!valid(g)||!worker) return
      let sub=await worker.pushManager.getSubscription()
      if(!valid(g))return
      if(sub){
        const actual=sub.options.applicationServerKey
        if(actual && btoa(String.fromCharCode(...new Uint8Array(actual))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")!==data.publicKey){await stopLocalDevice();sub=null}
      }
      if(!valid(g))return
      sub ??= await withSystemPrompt(()=>worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:applicationServerKey(data.publicKey!)}))
      if(!valid(g)){await setLocalDevice(null);return}
      const json=sub.toJSON()
      setNative(true)
      await register({operationId:crypto.randomUUID(),consent:true,name:name.trim()||"Mi dispositivo",subscription:{endpoint:sub.endpoint,expirationTime:sub.expirationTime,keys:{p256dh:json.keys!.p256dh,auth:json.keys!.auth}}})
    }catch(e){
      if(!valid(g))return
      // A 400 is final (e.g. a push service BataGris does not accept): retrying the same request cannot succeed.
      if(e instanceof CareRequestError&&e.status===400){
        setRegistration(null);setNative(false);void stopLocalDevice().catch(()=>{})
        setMessage("Este navegador no es compatible con los avisos de BataGris. Probá con otro navegador. El permiso del navegador por sí solo no activa avisos.")
        return
      }
      setMessage(`${(e as Error).message || "No pudimos comprobar la vinculación."} El permiso del navegador por sí solo no activa avisos.`)
    }
    finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  async function testNotice(){
    try{
      const worker=await deviceWorker(false)
      if(!worker)throw Error()
      await worker.showNotification("BataGris",{body:"Prueba local de este dispositivo. Los avisos reales muestran solo este tipo de texto.",icon:"/care/icon-192.png",badge:"/care/brand/badge-96.png",tag:"care-test"})
      setMessage("Mostramos un aviso de prueba en este dispositivo. Si no lo ves, revisá los ajustes de notificaciones del teléfono.")
    }catch{setMessage("No pudimos mostrar el aviso de prueba en este dispositivo.")}
  }
  async function remove(id:string){
    if(id===data?.currentDevice){try{await stopLocalDevice();setNative(false)}catch{setMessage("No pudimos comprobar la baja local. Podés desactivar notificaciones desde los ajustes del navegador.")}}
    const d=data?.devices.find(d=>d.id===id)
    if(d)await command({action:"remove_device",operationId:crypto.randomUUID(),deviceId:id,expectedVersion:d.version})
  }
  async function review(){
    if(!selection||!enabled||busyRef.current)return
    const g=generation.current
    setBusy(true);busyRef.current=true;setMessage("")
    try{const r=await io("",{selection},"PUT");if(valid(g)){setPreview(r.items);setReviewed(false);setOpen(true)}}
    catch(e){if(valid(g))setMessage((e as Error).message)}
    finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  async function chooseAgain(){
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setOpen(false);setSelection(null);setPreview(null);setReviewed(false);setMessage("")
    try{await load()}finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  const times=(at:string,zone:string)=>new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short",timeZone:zone}).format(new Date(at))
  const previewText=preview?.map(o=>`${o.date}. ${o.label}. ${o.at&&schedule?times(o.at,schedule.config.zone):"Sin instante válido"}. ${o.reason?reminderReasons[o.reason]||o.reason:"Aviso previsto"}.`)||[]
  return <section className="care-reminders" id="recordatorios" aria-label="Recordatorios personales">
    <h2 className="care-label">Recordatorios personales</h2>
    <details className="care-accordion" onToggle={e=>{if(e.currentTarget.open)void load()}}>
      <summary>🔔 Mis avisos y dispositivos</summary>
      <div className="care-card">
        <p>{reminderCopy("guide",locale)}</p>
        <p className="care-note">Un aviso por ocasión y dispositivo. No asigna responsables ni registra cumplimiento. No recomienda tomar, repetir, suspender o compensar una dosis.</p>
        <CareReader label="Escuchar configuración" enabled={enabled} sections={[{title:"Configurar recordatorios",lines:[reminderCopy("guide",locale),"El aviso muestra solamente BataGris y una invitación a abrir la aplicación. No muestra nombres ni información de salud. Abrir requiere iniciar sesión.","Cerrar sesión desactiva los avisos de esta cuenta en este navegador; los otros dispositivos conservan sus preferencias."]}]}/>
        {!data&&<p role="status">Comprobando configuración…</p>}
        {data&&!data.ready&&<p className="care-alert">{reminderCopy("unavailable",locale)}</p>}
        {data?.simulation&&<p className="care-alert">Prueba local: transporte y suscripción simulados. No acredita entrega externa.</p>}
        {support&&<p className="care-alert">{support}</p>}
        <h3>Este dispositivo</h3>
        <p className="care-note">Permiso del navegador: {permission==="granted"?"concedido":permission==="denied"?"denegado":"pendiente"}. {current&&native&&permission==="granted"?`Vínculo comprobado: ${current.name}.`:"No hay una vinculación activa comprobada en este navegador."}</p>
        <p className="care-note">El aviso es genérico, también en pantalla bloqueada. Activar contacta al servicio push del navegador. La red, el ahorro de batería y los ajustes del sistema pueden impedir o demorar el aviso.</p>
        <label className="care-field">Nombre de este dispositivo<input className="care-input" maxLength={60} placeholder="Mi dispositivo (por ejemplo, Teléfono de Ana)" value={name} disabled={busy||Boolean(registration)} onChange={e=>setName(e.target.value)}/></label>
        <button className="care-btn" disabled={!enabled||busy||!data?.ready||Boolean(support)||!prepared||(permission==="denied"&&!registration)} onClick={()=>void activate()}>{registration?"Comprobar o reintentar vinculación":current&&native?"Comprobar este dispositivo":"Activar este dispositivo"}</button>
        {/* Android can block a site's notifications even with the browser permission granted (HAL-C08):
            a local notification lets the person check, without the server or the push service. */}
        {current&&native&&permission==="granted"&&<p className="care-note"><button className="care-small-button" disabled={busy} onClick={()=>void testNotice()}>Probar un aviso en este dispositivo</button> Si no aparece, revisá en los ajustes del teléfono que las notificaciones de Chrome y de BataGris estén permitidas.</p>}
        {permission==="denied"&&<p>{reminderCopy("denied",locale)}</p>}
        {registration&&<p className="care-alert">La suscripción existe, pero falta comprobar su registro. Reintentar conserva el mismo pedido.</p>}
        {registration&&<button className="care-small-button" disabled={busy||!enabled} onClick={async()=>{try{await stopLocalDevice();setRegistration(null);setNative(false);setMessage("Suscripción local quitada. Los mensajes en tránsito no se pueden recuperar. Volvé a activar para comprobar el vínculo servidor.")}catch(e){setMessage((e as Error).message)}}}>Quitar suscripción local y volver a vincular</button>}
      </div>
      {data&&<>
        <div className="care-card">
          <h3>Mis preferencias</h3>
          <p>Cuenta: {data.account.enabled?"avisos habilitados":"avisos en pausa"} · {patient.name}: {data.patient.enabled?"habilitado":"sin habilitar / en pausa"}</p>
          <div className="care-actions">
            <button className="care-small-button" disabled={!enabled||busy||Boolean(pending)} onClick={()=>void command({action:"account",operationId:crypto.randomUUID(),expectedVersion:data.account.version,enabled:!data.account.enabled})}>{data.account.enabled?"Pausar todos mis avisos":"Habilitar mis avisos"}</button>
            <button className="care-small-button" disabled={!enabled||busy||Boolean(pending)} onClick={()=>void command({action:"patient",operationId:crypto.randomUUID(),expectedVersion:data.patient.version,enabled:!data.patient.enabled})}>{data.patient.enabled?"Pausar este paciente":"Habilitar este paciente"}</button>
          </div>
          <p className="care-note">Reanudar empieza desde ahora. No recupera avisos omitidos. Estas preferencias no afectan a otros integrantes.</p>
          <h3>Mis dispositivos</h3>
          {data.devices.length===0?<p>Sin dispositivos vinculados.</p>:data.devices.map(d=><div className="care-reminder-device" key={d.id}><div><strong>{d.name}</strong><p className="care-note">{d.enabled?"Vinculado":"Desvinculado"}{d.id===data.currentDevice?" · este navegador":""}</p></div>{d.enabled&&<button className="care-small-button" disabled={!enabled||busy||Boolean(pending)} onClick={()=>void remove(d.id)}>Quitar {d.name}</button>}</div>)}
        </div>
        <div className="care-form">
          <h3>Elegir una organización</h3>
          <p className="care-note">Las indicaciones sin organización suficiente no generan avisos. Una organización nueva requiere otra revisión.</p>
          <label>Organización del paciente<select className="care-input" value={selection?.scheduleId||""} disabled={!enabled||busy||Boolean(pending)} onChange={e=>edit(e.target.value)}><option value="">Elegir…</option>{schedules.map(s=><option key={s.id} value={s.id}>{instructionLabel(s.source.content,s.source.professionalSource)} · desde {careDate(s.config.start)}{s.closedAt?" · con cierre":""}</option>)}</select></label>
          {schedule&&selection&&<>
            <details><summary>Pauta recibida · versión {schedule.sourceVersion}</summary><InstructionSummary content={schedule.source.content} revision={schedule.source}/></details>
            <p>Organización: {{once:"Una ocasión puntual",daily:"Ocasiones por día",weekly:"Días de la semana",interval:"Intervalo de horas",conditional:"Cuando ocurre una condición"}[schedule.config.mode]} · {careDate(schedule.config.start)} a {schedule.config.end?careDate(schedule.config.end):"sin fin definido"}. Zona: <strong>{schedule.config.zone}</strong>.</p>
            {schedule.closedAt&&<p className="care-alert">{schedule.reason} · {times(schedule.closedAt,schedule.config.zone)}. Las ocasiones anteriores al cierre conservan su vigencia.</p>}
            {schedule.config.mode==="conditional"?<p className="care-alert">Esta pauta condicional no genera avisos periódicos. Las condiciones se registran cuando ocurren mediante Seguimiento.</p>:<fieldset disabled={!enabled||busy||Boolean(pending)}>
              <label className="care-check"><input type="checkbox" checked={selection.enabled} onChange={e=>{setSelection({...selection,enabled:e.target.checked});setPreview(null)}}/>Quiero recordar esta organización</label>
              {schedule.config.slots.map((slot,i)=><div className="care-field" key={i}><label>{slot.label}{slot.time?` · hora de la ocasión: ${slot.time}`:" · hora personal de aviso"}{!slot.time&&<input aria-label={`Hora de aviso para ${slot.label}`} className="care-input" type="time" value={selection.times[i]||""} onChange={e=>{const t=[...selection.times];t[i]=e.target.value||null;setSelection({...selection,times:t});setPreview(null)}}/>}</label></div>)}
              {schedule.config.mode==="interval"&&<p>Cada {schedule.config.hours} horas transcurridas desde {schedule.config.anchor}. Se avisa al instante de cada ocasión.</p>}
              <p className="care-note">Una hora personal de aviso no cambia lo indicado por el profesional. Se conserva la zona de la organización aunque viajes.</p>
              <fieldset><legend>Dispositivos para esta organización</legend>{data.devices.filter(d=>d.enabled).map(d=><label className="care-check" key={d.id}><input type="checkbox" checked={selection.devices.includes(d.id)} onChange={e=>{setSelection({...selection,devices:e.target.checked?[...selection.devices,d.id]:selection.devices.filter(id=>id!==d.id)});setPreview(null)}}/>{d.name}</label>)}</fieldset>
              {selection.enabled?<button className="care-btn" onClick={()=>void review()}>Revisar próximos avisos</button>:<button className="care-btn" onClick={()=>void command({action:"selection",operationId:crypto.randomUUID(),expectedVersion:selectionVersion,reviewed:true,selection})}>Confirmar desactivación</button>}
            </fieldset>}
          </>}
        </div>
        <details className="care-card"><summary>Próximos avisos y estados propios</summary>
          <p className="care-note">Calculados por servidor. Esta lista no acredita presentación externa. Aceptado significa que el servicio recibió el pedido; no demuestra que alguien lo vio. Los avisos vencen a los quince minutos.</p>
          {!data.preferences.some(p=>p.enabled)&&<p>No hay organizaciones elegidas. Vincular un dispositivo no programa avisos por sí solo.</p>}
          {!data.jobs.length&&<p>Sin trabajos de aviso registrados. El programador renueva periódicamente las organizaciones elegidas.</p>}
          {[...data.jobs].sort((a,b)=>a.at.localeCompare(b.at)).map(j=>{const s=schedules.find(s=>s.id===j.scheduleId);return <article className="care-reminder-job" key={j.id}><strong>{reminderStates[j.state]}</strong><p>{s?instructionLabel(s.source.content,s.source.professionalSource):"Organización"} · {s?times(j.at,s.config.zone):j.at} · {s?.config.zone}</p><p>{data.devices.find(d=>d.id===j.deviceId)?.name||"Dispositivo desvinculado"}{j.reason?` · ${reminderReasons[j.reason]||"La configuración cambió"}`:""}</p><a className="care-back" href={`/cuidado/avisos/${j.id}`}>Abrir ocasión</a></article>})}
        </details>
      </>}
      {message&&<div className="care-alert" role="status"><p>{message}</p><CareMessageAudio text={message}/></div>}
      {pending&&!busy&&<button className="care-btn" disabled={!enabled} onClick={()=>void command(pending)}>Comprobar o reintentar el mismo pedido</button>}
      <button className="care-small-button" disabled={!enabled||busy} onClick={()=>{setPrepareAttempt(n=>n+1);void load()}}>Actualizar estado</button>
    </details>
    <Dialog open={open} onOpenChange={value=>{if(!pending){setOpen(value);if(!value)setReviewed(false)}}}>
      <DialogContent className="care-dialog care-reminder-review"><DialogHeader><DialogTitle>Revisar mis recordatorios</DialogTitle><DialogDescription>{reminderCopy("review",locale)}</DialogDescription></DialogHeader>
        <p><strong>{patient.name}</strong> · {patient.hospitalName} · {schedule?.config.zone}</p>
        <p>Dispositivos: {selection?.devices.map(id=>data?.devices.find(d=>d.id===id)?.name).join(", ")||"Ninguno"}.</p>
        {data&&(!data.account.enabled||!data.patient.enabled)&&<p className="care-alert">La cuenta o este paciente están en pausa. Confirmar la selección no levanta esas pausas.</p>}
        <ul>{previewText.map((line,i)=><li key={i}>{line}</li>)}</ul>
        {!previewText.length&&<p>Sin ocasiones en los próximos siete días. El programador renovará el horizonte cuando corresponda.</p>}
        <CareReader label="Escuchar revisión de avisos" enabled={enabled} sections={[{title:"Recordatorios personales",lines:[patient.name,schedule?.config.zone||"",...previewText]}]}/>
        {message&&<div className="care-alert" role="status"><p>{message}</p><CareMessageAudio text={message}/></div>}
        {message&&!pending&&<button className="care-small-button" disabled={!enabled||busy} onClick={()=>void chooseAgain()}>Descartar esta edición y volver a elegir la organización</button>}
        {pending&&!busy&&<button className="care-btn" disabled={!enabled} onClick={()=>void command(pending)}>Comprobar o reintentar el mismo pedido</button>}
        <label className="care-check"><input type="checkbox" checked={reviewed} disabled={busy||Boolean(pending)} onChange={e=>setReviewed(e.target.checked)}/>Revisé paciente, organización, zona y dispositivos.</label>
        <button className="care-btn" disabled={!enabled||!reviewed||busy||Boolean(pending)} onClick={()=>selection&&void command({action:"selection",operationId:crypto.randomUUID(),expectedVersion:selectionVersion,reviewed:true,selection})}>Confirmar mis recordatorios</button>
      </DialogContent>
    </Dialog>
  </section>
}
