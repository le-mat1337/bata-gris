"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { followListSchema, type Schedule } from "@/lib/care/follow-up"
import { reminderCopy, reminderReasons, reminderStates, type ReminderCommand, type ReminderOverview, type ReminderPreview, type ReminderRegister, type ReminderSelection } from "@/lib/care/reminders"
import { instructionLabel, InstructionSummary } from "./instruction-summary"
import { careDate } from "@/lib/care/datetime"
import { zoneLabel } from "./proto/habit-confirm"
import { useCareIO, CareRequestError } from "./use-care-io"
import { CareMessageAudio, CareReader } from "./care-reader"
import { useCareAssistance } from "./assistance-provider"
import { applicationServerKey, deviceWorker, pushSupport, setLocalDevice, stopLocalDevice } from "./reminder-device"
import { withSystemPrompt } from "./system-prompt"
import { lugarDe } from "@/lib/care/personal"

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
  const [reviewed,setReviewed]=useState(false),[step,setStep]=useState<1|2>(1)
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
    setPreview(null);setReviewed(false);setMessage("");setStep(1)
  }
  async function command(c:ReminderCommand){
    if(!allowed.current||busyRef.current)return
    busyRef.current=true;setBusy(true);setPending(c);setMessage("")
    try{await io("",c);if(!live.current||!allowed.current)return;setPending(null);setStep(1);setPreview(null);setSelection(null);setMessage(reminderCopy("saved",locale));await load()}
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
    try{const r=await io("",{selection},"PUT");if(valid(g)){setPreview(r.items);setReviewed(false)}}
    catch(e){if(valid(g))setMessage((e as Error).message)}
    finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  async function chooseAgain(){
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setStep(1);setSelection(null);setPreview(null);setReviewed(false);setMessage("")
    try{await load()}finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  const times=(at:string,zone:string)=>new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short",timeZone:zone}).format(new Date(at))
  const previewText=preview?.map(o=>`${o.date}. ${o.label}. ${o.at&&schedule?times(o.at,schedule.config.zone):"Sin instante válido"}. ${o.reason?reminderReasons[o.reason]||o.reason:"Aviso previsto"}.`)||[]
  // Pantalla de avisos (mockup 18): preferencias, este dispositivo y, por organización, dos pasos planos:
  // qué recordar y en qué dispositivos. Sin un dispositivo activado no se confirma (HAL-14).
  const enabledDevices=data?.devices.filter(d=>d.enabled)??[]
  const noDevice=Boolean(selection?.enabled&&enabledDevices.length===0)
  const noneChosen=Boolean(selection?.enabled&&enabledDevices.length>0&&selection.devices.length===0)
  const btn="min-h-11 px-4 text-[0.9375rem]"
  const card="cuidado-card space-y-4 p-5"
  const h2="text-[1.0625rem] font-medium"
  const note="text-[0.9375rem] text-care-muted"
  const alert="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]"
  const activateButton=<button type="button" className={`cuidado-btn-outline ${btn}`} disabled={!enabled||busy||!data?.ready||Boolean(support)||!prepared||(permission==="denied"&&!registration)} onClick={()=>void activate()}>{registration?"Comprobar o reintentar vinculación":current&&native?"Comprobar este dispositivo":"Activar avisos en este dispositivo"}</button>
  const mode=(m:Schedule["config"]["mode"])=>({once:"Una ocasión puntual",daily:"Ocasiones por día",weekly:"Días de la semana",interval:"Intervalo de horas",conditional:"Cuando ocurre una condición"}[m])
  return <section className="space-y-5" id="recordatorios" aria-label="Recordatorios personales">
    {message&&<div className="rounded-2xl bg-care-purple-soft p-4 text-[0.9375rem]" role="status"><p>{message}</p><CareMessageAudio text={message}/></div>}
    {pending&&!busy&&<button type="button" className="cuidado-btn w-full" disabled={!enabled} onClick={()=>void command(pending)}>Comprobar o reintentar el mismo pedido</button>}
    {!data&&<div className={card}><p role="status" className="text-care-muted">Comprobando tus avisos…</p></div>}
    {data&&!data.ready&&<p className={alert}>{reminderCopy("unavailable",locale)}</p>}
    {data?.simulation&&<p className={alert}>Prueba local: transporte y suscripción simulados. No acredita entrega externa.</p>}
    {data&&<div className={card} aria-labelledby="av-prefs">
      <h2 id="av-prefs" className={h2}>Tus avisos</h2>
      <div className="flex flex-wrap items-center justify-between gap-2"><p>Avisos de tu cuenta: <strong className="font-medium">{data.account.enabled?"activados":"en pausa"}</strong></p><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>void command({action:"account",operationId:crypto.randomUUID(),expectedVersion:data.account.version,enabled:!data.account.enabled})}>{data.account.enabled?"Pausar todos mis avisos":"Habilitar mis avisos"}</button></div>
      <div className="flex flex-wrap items-center justify-between gap-2"><p>Avisos de {patient.name}: <strong className="font-medium">{data.patient.enabled?"activados":"sin habilitar o en pausa"}</strong></p><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>void command({action:"patient",operationId:crypto.randomUUID(),expectedVersion:data.patient.version,enabled:!data.patient.enabled})}>{data.patient.enabled?"Pausar este paciente":"Habilitar este paciente"}</button></div>
      <p className={note}>Son tus preferencias: no cambian los avisos de otros integrantes. Reanudar empieza desde ahora y no recupera avisos omitidos.</p>
    </div>}
    <div className={card} aria-labelledby="av-device">
      <h2 id="av-device" className={h2}>Este dispositivo</h2>
      {support&&<p className={alert}>{support}</p>}
      <p className={note}>Permiso del navegador: {permission==="granted"?"concedido":permission==="denied"?"denegado":"pendiente"}. {current&&native&&permission==="granted"?`Vínculo comprobado: ${current.name}.`:"No hay una vinculación activa comprobada en este navegador."}</p>
      <div><label className="cuidado-label" htmlFor="av-nombre">Nombre de este dispositivo</label><input id="av-nombre" className="cuidado-field" maxLength={60} placeholder="ej: Teléfono de Ana" value={name} disabled={busy||Boolean(registration)} onChange={e=>setName(e.target.value)}/></div>
      <div className="flex flex-wrap gap-2">{activateButton}{current&&native&&permission==="granted"&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={busy} onClick={()=>void testNotice()}>Probar un aviso en este dispositivo</button>}</div>
      {current&&native&&permission==="granted"&&<p className={note}>Si la prueba no aparece, revisá en los ajustes del teléfono que las notificaciones de Chrome y de BataGris estén permitidas.</p>}
      {permission==="denied"&&<p className={alert}>{reminderCopy("denied",locale)}</p>}
      {registration&&<p className={alert}>La suscripción existe, pero falta comprobar su registro. Reintentar conserva el mismo pedido.</p>}
      {registration&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={busy||!enabled} onClick={async()=>{try{await stopLocalDevice();setRegistration(null);setNative(false);setMessage("Suscripción local quitada. Los mensajes en tránsito no se pueden recuperar. Volvé a activar para comprobar el vínculo servidor.")}catch(e){setMessage((e as Error).message)}}}>Quitar suscripción local y volver a vincular</button>}
      <p className={note}>El aviso es genérico, también con la pantalla bloqueada: muestra solo BataGris y una invitación a abrir la aplicación. La red, el ahorro de batería y los ajustes del sistema pueden impedir o demorar el aviso.</p>
      {data&&<><h3 className="font-medium">Tus dispositivos</h3>{data.devices.length===0?<p className="text-care-muted">Sin dispositivos vinculados.</p>:<ul className="divide-y divide-care-line">{data.devices.map(d=><li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><div><p className="font-medium">{d.name}</p><p className={note}>{d.enabled?"Vinculado":"Desvinculado"}{d.id===data.currentDevice?" · este navegador":""}</p></div>{d.enabled&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>void remove(d.id)}>Quitar {d.name}</button>}</li>)}</ul>}</>}
    </div>
    {data&&<div className={card} aria-labelledby="av-orgs">
      <h2 id="av-orgs" className={h2}>{selection&&schedule?`${step===1?"Paso 1 de 2 · Qué recordar":"Paso 2 de 2 · En qué dispositivos"}`:"¿Qué querés recordar?"}</h2>
      {!selection&&<>
        <p className={note}>Cada indicación organizada se configura por separado. Las que no están organizadas no generan avisos.</p>
        {schedules.length===0?<p className="text-care-muted">Todavía no hay indicaciones organizadas. Organizalas en Hábitos y avisos.</p>:<ul className="divide-y divide-care-line">{schedules.map(s=>{const p=data.preferences.find(p=>p.scheduleId===s.id);const on=Boolean(p?.enabled);return <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0 flex-1"><p className="care-literal font-medium">{instructionLabel(s.source.content,s.source.professionalSource)}</p><p className={note}>{mode(s.config.mode)} · desde {careDate(s.config.start)}{s.closedAt?" · con cierre":""}</p><p className={note}>{on?`Avisos en ${p!.devices.map(id=>data.devices.find(d=>d.id===id)?.name).filter(Boolean).join(", ")||"ningún dispositivo"}`:"Sin avisos"}</p></div><button type="button" className={`cuidado-btn-outline ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>edit(s.id)} aria-label={`Configurar avisos de ${instructionLabel(s.source.content,s.source.professionalSource)}`}>Configurar</button></li>})}</ul>}
      </>}
      {schedule&&selection&&<>
        <ol className="flex flex-wrap items-center gap-3" aria-label={`Paso ${step} de 2`}><li className={step===1?"font-medium":"text-care-muted"}>1 · Qué recordar</li><li aria-hidden="true" className="h-px w-8 bg-care-line-strong"/><li className={step===2?"font-medium":"text-care-muted"}>2 · En qué dispositivos</li></ol>
        <p className="care-literal font-medium">{instructionLabel(schedule.source.content,schedule.source.professionalSource)}</p>
        <p className={note}>{mode(schedule.config.mode)} · {careDate(schedule.config.start)} a {schedule.config.end?careDate(schedule.config.end):"sin fin definido"} · hora de {zoneLabel(schedule.config.zone)}</p>
        <details><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem]">Pauta recibida · versión {schedule.sourceVersion}</summary><InstructionSummary content={schedule.source.content} revision={schedule.source}/></details>
        {schedule.closedAt&&<p className={alert}>{schedule.reason} · {times(schedule.closedAt,schedule.config.zone)}. Las ocasiones anteriores al cierre conservan su vigencia.</p>}
        {schedule.config.mode==="conditional"?<p className={alert}>Esta pauta condicional no genera avisos periódicos. Las condiciones se registran cuando ocurren mediante Seguimiento.</p>:<fieldset disabled={!enabled||busy||Boolean(pending)} className="space-y-4">
          {step===1&&<>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={selection.enabled} onChange={e=>{setSelection({...selection,enabled:e.target.checked});setPreview(null)}}/><span className="font-medium">Quiero recordar esta organización</span></label>
            {selection.enabled&&schedule.config.slots.map((slot,i)=><div key={i}>{slot.time?<p>{slot.label} · hora de la ocasión: {slot.time}</p>:<><label className="cuidado-label" htmlFor={`av-hora-${i}`}>Hora del aviso · {slot.label}</label><input id={`av-hora-${i}`} aria-label={`Hora de aviso para ${slot.label}`} className="cuidado-field num" style={{maxWidth:"10rem"}} type="time" value={selection.times[i]||""} onChange={e=>{const t=[...selection.times];t[i]=e.target.value||null;setSelection({...selection,times:t});setPreview(null)}}/></>}</div>)}
            {selection.enabled&&schedule.config.mode==="interval"&&<p>Cada {schedule.config.hours} horas transcurridas desde {schedule.config.anchor}. Se avisa al instante de cada ocasión.</p>}
            <p className={note}>Una hora personal de aviso no cambia lo indicado por el profesional. Se conserva la zona de la organización aunque viajes.</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row"><button type="button" className="cuidado-btn-outline" onClick={()=>void chooseAgain()}>Volver a la lista</button>{selection.enabled?<button type="button" className="cuidado-btn flex-1" onClick={()=>setStep(2)}>Siguiente: dispositivos</button>:<button type="button" className="cuidado-btn flex-1" onClick={()=>void command({action:"selection",operationId:crypto.randomUUID(),expectedVersion:selectionVersion,reviewed:true,selection})}>Confirmar desactivación</button>}</div>
          </>}
          {step===2&&<>
            {noDevice?<div role="alert" className="space-y-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4"><p className="font-medium">Todavía no hay un dispositivo activado.</p><p className="text-[0.9375rem]">Sin un dispositivo, los avisos no se muestran. Activá este dispositivo: el navegador te va a pedir permiso para mostrar notificaciones.</p>{activateButton}</div>:<fieldset><legend className="cuidado-label">¿Dónde te avisamos?</legend><div className="space-y-2">{enabledDevices.map(d=><label key={d.id} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={selection.devices.includes(d.id)} onChange={e=>{setSelection({...selection,devices:e.target.checked?[...selection.devices,d.id]:selection.devices.filter(id=>id!==d.id)});setPreview(null)}}/><span><span className="block font-medium">{d.name}</span><span className={`block ${note}`}>{d.id===data.currentDevice?"Este dispositivo":"Otro dispositivo vinculado"}</span></span></label>)}</div></fieldset>}
            {noneChosen&&<p className={note} id="av-sin-elegir">Elegí al menos un dispositivo para revisar los avisos.</p>}
            {!preview&&!noDevice&&<button type="button" className="cuidado-btn-outline w-full" disabled={noneChosen} aria-describedby={noneChosen?"av-sin-elegir":undefined} onClick={()=>void review()}>Revisar próximos avisos</button>}
            {preview&&<div className="space-y-3 rounded-2xl bg-care-bg2 p-4">
              <p className="font-medium">Próximos avisos</p>
              <p className="text-[0.9375rem]"><strong className="font-medium">{patient.name}</strong> · {lugarDe(patient)} · hora de {zoneLabel(schedule.config.zone)}. Dispositivos: {selection.devices.map(id=>data.devices.find(d=>d.id===id)?.name).join(", ")||"ninguno"}.</p>
              {(!data.account.enabled||!data.patient.enabled)&&<p className={alert}>La cuenta o este paciente están en pausa. Confirmar la selección no levanta esas pausas.</p>}
              {previewText.length?<ul className="list-disc space-y-1 pl-5 text-[0.9375rem]">{previewText.map((line,i)=><li key={i}>{line}</li>)}</ul>:<p className="text-[0.9375rem]">Sin ocasiones en los próximos siete días. El programador renovará el horizonte cuando corresponda.</p>}
              <CareReader label="Escuchar revisión de avisos" enabled={enabled} sections={[{title:"Recordatorios personales",lines:[patient.name,schedule.config.zone?`Hora de ${zoneLabel(schedule.config.zone)}`:"",...previewText]}]}/>
              <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={reviewed} disabled={busy||Boolean(pending)} onChange={e=>setReviewed(e.target.checked)}/><span>Revisé paciente, organización, zona y dispositivos.</span></label>
            </div>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row"><button type="button" className="cuidado-btn-outline" onClick={()=>{setStep(1);setPreview(null);setReviewed(false)}}>Volver a qué recordar</button>{preview&&<button type="button" className="cuidado-btn flex-1" disabled={!enabled||!reviewed||busy||Boolean(pending)||noDevice||selection.devices.length===0} onClick={()=>void command({action:"selection",operationId:crypto.randomUUID(),expectedVersion:selectionVersion,reviewed:true,selection})}>Confirmar avisos</button>}</div>
            {message&&!pending&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy} onClick={()=>void chooseAgain()}>Descartar esta edición y volver a elegir la organización</button>}
          </>}
        </fieldset>}
      </>}
    </div>}
    {data&&<details className={card}><summary className="flex min-h-11 cursor-pointer items-center font-medium">Próximos avisos y estados</summary>
      <p className={note}>Calculados por servidor. Esta lista no acredita presentación externa: «aceptado» significa que el servicio recibió el pedido, no que alguien lo vio. Los avisos vencen a los quince minutos.</p>
      {!data.preferences.some(p=>p.enabled)&&<p className="text-care-muted">No hay organizaciones elegidas. Vincular un dispositivo no programa avisos por sí solo.</p>}
      {!data.jobs.length&&<p className="text-care-muted">Sin trabajos de aviso registrados. El programador renueva periódicamente las organizaciones elegidas.</p>}
      <ul className="divide-y divide-care-line">{[...data.jobs].sort((a,b)=>a.at.localeCompare(b.at)).map(j=>{const s=schedules.find(s=>s.id===j.scheduleId);return <li key={j.id} className="space-y-1 py-3"><p className="font-medium">{reminderStates[j.state]}</p><p className="text-[0.9375rem]">{s?instructionLabel(s.source.content,s.source.professionalSource):"Organización"} · {s?times(j.at,s.config.zone):j.at}{s?` · hora de ${zoneLabel(s.config.zone)}`:""}</p><p className={note}>{data.devices.find(d=>d.id===j.deviceId)?.name||"Dispositivo desvinculado"}{j.reason?` · ${reminderReasons[j.reason]||"La configuración cambió"}`:""}</p><a className="cuidado-link inline-flex min-h-11 items-center" href={`/cuidado/avisos/${j.id}`}>Abrir ocasión</a></li>})}</ul>
    </details>}
    <div className="flex flex-wrap gap-2"><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy} onClick={()=>{setPrepareAttempt(n=>n+1);void load()}}>Actualizar estado</button></div>
    <details className={card}><summary className="flex min-h-11 cursor-pointer items-center font-medium">Cómo funcionan los avisos</summary>
    <div className="mt-2 space-y-3"><p className={note}>{reminderCopy("guide",locale)} Un aviso por ocasión y dispositivo: no asigna responsables ni registra cumplimiento, y no recomienda tomar, repetir, suspender o compensar una dosis. Cerrar sesión desactiva los avisos de esta cuenta en este navegador; los otros dispositivos conservan sus preferencias.</p>
    <CareReader label="Escuchar cómo funcionan los avisos" enabled={enabled} sections={[{title:"Configurar recordatorios",lines:[reminderCopy("guide",locale),"El aviso muestra solamente BataGris y una invitación a abrir la aplicación. No muestra nombres ni información de salud. Abrir requiere iniciar sesión.","Cerrar sesión desactiva los avisos de esta cuenta en este navegador; los otros dispositivos conservan sus preferencias."]}]}/></div></details>
  </section>
}
