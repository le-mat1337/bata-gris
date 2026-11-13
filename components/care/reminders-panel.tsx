"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { useLocale, useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { followListSchema, type Schedule } from "@/lib/care/follow-up"
import { isReminderReason, reminderCopy, type ReminderCommand, type ReminderOverview, type ReminderPreview, type ReminderRegister, type ReminderSelection } from "@/lib/care/reminders"
import { instructionLabel, InstructionSummary } from "./instruction-summary"
import { formatDay } from "@/lib/i18n/format"
import { zoneLabel } from "./proto/habit-confirm"
import { useCareIO, CareRequestError } from "./use-care-io"
import { CareMessageAudio, CareReader } from "./care-reader"
import { useCareLocale } from "./assistance-provider"
import { applicationServerKey, deviceWorker, LocalDeviceError, pushSupport, setLocalDevice, stopLocalDevice, type PushSupportProblem } from "./reminder-device"
import { withSystemPrompt } from "./system-prompt"
import { lugarDe } from "@/lib/care/personal"
import { slotLabel } from "./sections/today"

// Marcado de t.rich: el estado y el nombre en negrita, como antes.
const strong=(chunks:ReactNode)=><strong className="font-medium">{chunks}</strong>
export function CareReminders({patient,enabled,onDenied}:{patient:CarePatientSummary;enabled:boolean;onDenied:()=>void}) {
  const locale=useCareLocale(),ui=useLocale(),t=useTranslations("careReminders"),tToday=useTranslations("careToday"),ti=useTranslations("careInstructions"),td=useTranslations("careDeliveries"),tw=useTranslations("careWellbeing")
  // Los errores locales del service worker llegan como código; el resto ya viene traducido (servidor o CareRequestError).
  const failure=useCallback((e:unknown)=>e instanceof LocalDeviceError?t(`device.${e.code}`):(e as Error).message,[t])
  const day=(value:string)=>formatDay(ui,value)
  const io=useCareIO(`/api/care/circles/${patient.circleId}/reminders`,enabled,onDenied)
  const follow=useCareIO(`/api/care/circles/${patient.circleId}/follow-up`,enabled,onDenied)
  const deviceIO=useCareIO("/api/care/devices",enabled,onDenied)
  const [data,setData]=useState<ReminderOverview|null>(null),[schedules,setSchedules]=useState<Schedule[]>([])
  const [selection,setSelection]=useState<ReminderSelection|null>(null),[preview,setPreview]=useState<ReminderPreview|null>(null)
  const [pending,setPending]=useState<ReminderCommand|null>(null),[registration,setRegistration]=useState<ReminderRegister|null>(null)
  const [message,setMessage]=useState(""),[busy,setBusy]=useState(false),[name,setName]=useState("")
  const [support,setSupport]=useState<PushSupportProblem|null>(null),[permission,setPermission]=useState<NotificationPermission>("default"),[prepared,setPrepared]=useState(false),[native,setNative]=useState(false)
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
    }catch(e){if(live.current&&allowed.current&&sequence===loadSequence.current)setMessage(failure(e))}
  },[io,follow,failure])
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
      }catch{if(current)setMessage(t("device.prepareFailed"))}
    }
    void prepare()
    return()=>{current=false}
  },[enabled,deviceIO,prepareAttempt,t])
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
    try{await io("",c);if(!live.current||!allowed.current)return;setPending(null);setStep(1);setPreview(null);setSelection(null);setMessage(reminderCopy("saved",locale,t));await load()}
    catch(e){if(live.current&&allowed.current){if(e instanceof CareRequestError && [400,409,429].includes(e.status))setPending(null);setMessage(e instanceof CareRequestError?e.message:reminderCopy("uncertain",locale,t))}}
    finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  async function register(input:ReminderRegister){
    const g=generation.current
    setRegistration(input)
    const result=await deviceIO("",input)
    if(!valid(g))return
    const confirmed:ReminderOverview=await io()
    if(!valid(g))return
    if(confirmed.currentDevice!==result.deviceId || !confirmed.devices.some(d=>d.id===result.deviceId&&d.enabled))throw Error(t("device.linkChanged"))
    await setLocalDevice(result.deviceId)
    if(!valid(g))return
    setRegistration(null);setData(confirmed);setNative(true);setMessage(t("panel.linked"))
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
      if(granted!=="granted"){setMessage(reminderCopy("denied",locale,t));return}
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
      await register({operationId:crypto.randomUUID(),consent:true,name:name.trim()||t("device.defaultName"),subscription:{endpoint:sub.endpoint,expirationTime:sub.expirationTime,keys:{p256dh:json.keys!.p256dh,auth:json.keys!.auth}}})
    }catch(e){
      if(!valid(g))return
      // A 400 is final (e.g. a push service BataGris does not accept): retrying the same request cannot succeed.
      if(e instanceof CareRequestError&&e.status===400){
        setRegistration(null);setNative(false);void stopLocalDevice().catch(()=>{})
        setMessage(t("panel.incompatible"))
        return
      }
      setMessage(t("device.linkFailed",{reason:failure(e)||t("device.linkUnverified")}))
    }
    finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  async function testNotice(){
    try{
      const worker=await deviceWorker(false)
      if(!worker)throw Error()
      await worker.showNotification("BataGris",{body:t("panel.testBody"),icon:"/care/icon-192.png",badge:"/care/brand/badge-96.png",tag:"care-test"})
      setMessage(t("device.testShown"))
    }catch{setMessage(t("device.testFailed"))}
  }
  async function remove(id:string){
    if(id===data?.currentDevice){try{await stopLocalDevice();setNative(false)}catch{setMessage(t("panel.localRemoveFailed"))}}
    const d=data?.devices.find(d=>d.id===id)
    if(d)await command({action:"remove_device",operationId:crypto.randomUUID(),deviceId:id,expectedVersion:d.version})
  }
  async function review(){
    if(!selection||!enabled||busyRef.current)return
    const g=generation.current
    setBusy(true);busyRef.current=true;setMessage("")
    try{const r=await io("",{selection},"PUT");if(valid(g)){setPreview(r.items);setReviewed(false)}}
    catch(e){if(valid(g))setMessage(failure(e))}
    finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  async function chooseAgain(){
    if(busyRef.current)return
    busyRef.current=true;setBusy(true);setStep(1);setSelection(null);setPreview(null);setReviewed(false);setMessage("")
    try{await load()}finally{busyRef.current=false;if(live.current)setBusy(false)}
  }
  const times=(at:string,zone:string)=>new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short",timeZone:zone}).format(new Date(at))
  const reason=(code:string)=>isReminderReason(code)?t(`reasons.${code}`):null
  const previewText=preview?.map(o=>`${o.date}. ${slotLabel(o.label,tToday,ti)}. ${o.at&&schedule?times(o.at,schedule.config.zone):t("panel.noInstant")}. ${o.reason?reason(o.reason)||o.reason:t("panel.planned")}.`)||[]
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
  const activateButton=<button type="button" className={`cuidado-btn-outline ${btn}`} disabled={!enabled||busy||!data?.ready||Boolean(support)||!prepared||(permission==="denied"&&!registration)} onClick={()=>void activate()}>{registration?t("device.retryLink"):current&&native?t("panel.checkDevice"):t("device.activate")}</button>
  const mode=(m:Schedule["config"]["mode"])=>t(`panel.modes.${m}`)
  return <section className="space-y-5" id="recordatorios" aria-label={t("panel.aria")}>
    {message&&<div className="rounded-2xl bg-care-purple-soft p-4 text-[0.9375rem]" role="status"><p>{message}</p><CareMessageAudio text={message}/></div>}
    {pending&&!busy&&<button type="button" className="cuidado-btn w-full" disabled={!enabled} onClick={()=>void command(pending)}>{t("panel.retrySame")}</button>}
    {!data&&<div className={card}><p role="status" className="text-care-muted">{t("panel.checking")}</p></div>}
    {data&&!data.ready&&<p className={alert}>{reminderCopy("unavailable",locale,t)}</p>}
    {data?.simulation&&<p className={alert}>{t("simulation")}</p>}
    {data&&<div className={card} aria-labelledby="av-prefs">
      <h2 id="av-prefs" className={h2}>{t("panel.yourNotices")}</h2>
      <div className="flex flex-wrap items-center justify-between gap-2"><p>{t.rich("panel.account",{state:data.account.enabled?"on":"off",strong})}</p><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>void command({action:"account",operationId:crypto.randomUUID(),expectedVersion:data.account.version,enabled:!data.account.enabled})}>{data.account.enabled?t("panel.pauseAll"):t("panel.enableAll")}</button></div>
      <div className="flex flex-wrap items-center justify-between gap-2"><p>{t.rich("panel.patient",{name:patient.name,state:data.patient.enabled?"on":"off",strong})}</p><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>void command({action:"patient",operationId:crypto.randomUUID(),expectedVersion:data.patient.version,enabled:!data.patient.enabled})}>{data.patient.enabled?t("panel.pausePatient"):t("panel.enablePatient")}</button></div>
      <p className={note}>{t("panel.prefsNote")}</p>
    </div>}
    <div className={card} aria-labelledby="av-device">
      <h2 id="av-device" className={h2}>{t("device.thisDevice")}</h2>
      {support&&<p className={alert}>{t(`support.${support}`)}</p>}
      <p className={note}>{t("device.permission",{permission})} {current&&native&&permission==="granted"?t("panel.linkVerified",{name:current.name}):t("panel.noLink")}</p>
      <div><label className="cuidado-label" htmlFor="av-nombre">{t("device.name")}</label><input id="av-nombre" className="cuidado-field" maxLength={60} placeholder={t("panel.namePlaceholder")} value={name} disabled={busy||Boolean(registration)} onChange={e=>setName(e.target.value)}/></div>
      <div className="flex flex-wrap gap-2">{activateButton}{current&&native&&permission==="granted"&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={busy} onClick={()=>void testNotice()}>{t("panel.test")}</button>}</div>
      {current&&native&&permission==="granted"&&<p className={note}>{t("panel.testHint")}</p>}
      {permission==="denied"&&<p className={alert}>{reminderCopy("denied",locale,t)}</p>}
      {registration&&<p className={alert}>{t("panel.pendingRegistration")}</p>}
      {registration&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={busy||!enabled} onClick={async()=>{try{await stopLocalDevice();setRegistration(null);setNative(false);setMessage(t("panel.localRemoved"))}catch(e){setMessage(failure(e))}}}>{t("panel.removeLocal")}</button>}
      <p className={note}>{t("panel.genericNote")}</p>
      {data&&<><h3 className="font-medium">{t("panel.yourDevices")}</h3>{data.devices.length===0?<p className="text-care-muted">{t("panel.noDevices")}</p>:<ul className="divide-y divide-care-line">{data.devices.map(d=><li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><div><p className="font-medium">{d.name}</p><p className={note}>{t("panel.deviceState",{state:d.enabled?"on":"off",current:d.id===data.currentDevice?"yes":"no"})}</p></div>{d.enabled&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>void remove(d.id)}>{t("panel.remove",{name:d.name})}</button>}</li>)}</ul>}</>}
    </div>
    {data&&<div className={card} aria-labelledby="av-orgs">
      <h2 id="av-orgs" className={h2}>{selection&&schedule?(step===1?t("panel.step1Title"):t("panel.step2Title")):t("panel.whatTitle")}</h2>
      {!selection&&<>
        <p className={note}>{t("panel.eachSeparately")}</p>
        {schedules.length===0?<p className="text-care-muted">{t("panel.noSchedules")}</p>:<ul className="divide-y divide-care-line">{schedules.map(s=>{const p=data.preferences.find(p=>p.scheduleId===s.id);const on=Boolean(p?.enabled);return <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0 flex-1"><p className="care-literal font-medium">{instructionLabel(s.source.content,s.source.professionalSource,ti,td)}</p><p className={note}>{t("panel.scheduleMeta",{mode:mode(s.config.mode),start:day(s.config.start),closed:s.closedAt?"yes":"no"})}</p><p className={note}>{on?t("panel.noticesOn",{devices:p!.devices.map(id=>data.devices.find(d=>d.id===id)?.name).filter(Boolean).join(", ")||t("panel.noDevice")}):t("panel.noNotices")}</p></div><button type="button" className={`cuidado-btn-outline ${btn}`} disabled={!enabled||busy||Boolean(pending)} onClick={()=>edit(s.id)} aria-label={t("panel.configureAria",{name:instructionLabel(s.source.content,s.source.professionalSource,ti,td)})}>{t("panel.configure")}</button></li>})}</ul>}
      </>}
      {schedule&&selection&&<>
        <ol className="flex flex-wrap items-center gap-3" aria-label={t("panel.stepAria",{step})}><li className={step===1?"font-medium":"text-care-muted"}>{t("panel.step1")}</li><li aria-hidden="true" className="h-px w-8 bg-care-line-strong"/><li className={step===2?"font-medium":"text-care-muted"}>{t("panel.step2")}</li></ol>
        <p className="care-literal font-medium">{instructionLabel(schedule.source.content,schedule.source.professionalSource,ti,td)}</p>
        <p className={note}>{t("panel.scheduleRange",{mode:mode(schedule.config.mode),start:day(schedule.config.start),end:schedule.config.end?day(schedule.config.end):t("panel.noEnd"),zone:zoneLabel(schedule.config.zone,ti)})}</p>
        <details><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem]">{t("panel.planVersion",{version:String(schedule.sourceVersion)})}</summary><InstructionSummary content={schedule.source.content} revision={schedule.source}/></details>
        {schedule.closedAt&&<p className={alert}>{t("panel.closed",{reason:String(schedule.reason),at:times(schedule.closedAt,schedule.config.zone)})}</p>}
        {schedule.config.mode==="conditional"?<p className={alert}>{t("panel.conditional")}</p>:<fieldset disabled={!enabled||busy||Boolean(pending)} className="space-y-4">
          {step===1&&<>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={selection.enabled} onChange={e=>{setSelection({...selection,enabled:e.target.checked});setPreview(null)}}/><span className="font-medium">{t("panel.wantRemind")}</span></label>
            {selection.enabled&&schedule.config.slots.map((slot,i)=><div key={i}>{slot.time?<p>{t("panel.slotTime",{label:slotLabel(slot.label,tToday,ti),time:slot.time})}</p>:<><label className="cuidado-label" htmlFor={`av-hora-${i}`}>{t("panel.slotNoticeTime",{label:slotLabel(slot.label,tToday,ti)})}</label><input id={`av-hora-${i}`} aria-label={t("panel.slotAria",{label:slotLabel(slot.label,tToday,ti)})} className="cuidado-field num" style={{maxWidth:"10rem"}} type="time" value={selection.times[i]||""} onChange={e=>{const next=[...selection.times];next[i]=e.target.value||null;setSelection({...selection,times:next});setPreview(null)}}/></>}</div>)}
            {selection.enabled&&schedule.config.mode==="interval"&&<p>{t("panel.interval",{hours:schedule.config.hours??0,anchor:String(schedule.config.anchor)})}</p>}
            <p className={note}>{t("panel.personalTime")}</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row"><button type="button" className="cuidado-btn-outline" onClick={()=>void chooseAgain()}>{t("panel.backToList")}</button>{selection.enabled?<button type="button" className="cuidado-btn flex-1" onClick={()=>setStep(2)}>{t("panel.nextDevices")}</button>:<button type="button" className="cuidado-btn flex-1" onClick={()=>void command({action:"selection",operationId:crypto.randomUUID(),expectedVersion:selectionVersion,reviewed:true,selection})}>{t("panel.confirmDisable")}</button>}</div>
          </>}
          {step===2&&<>
            {noDevice?<div role="alert" className="space-y-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4"><p className="font-medium">{t("panel.noDeviceTitle")}</p><p className="text-[0.9375rem]">{t("panel.noDeviceBody")}</p>{activateButton}</div>:<fieldset><legend className="cuidado-label">{t("where")}</legend><div className="space-y-2">{enabledDevices.map(d=><label key={d.id} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={selection.devices.includes(d.id)} onChange={e=>{setSelection({...selection,devices:e.target.checked?[...selection.devices,d.id]:selection.devices.filter(id=>id!==d.id)});setPreview(null)}}/><span><span className="block font-medium">{d.name}</span><span className={`block ${note}`}>{d.id===data.currentDevice?t("device.thisDevice"):t("device.otherDevice")}</span></span></label>)}</div></fieldset>}
            {noneChosen&&<p className={note} id="av-sin-elegir">{t("panel.chooseOne")}</p>}
            {!preview&&!noDevice&&<button type="button" className="cuidado-btn-outline w-full" disabled={noneChosen} aria-describedby={noneChosen?"av-sin-elegir":undefined} onClick={()=>void review()}>{t("panel.reviewNext")}</button>}
            {preview&&<div className="space-y-3 rounded-2xl bg-care-bg2 p-4">
              <p className="font-medium">{t("upcoming")}</p>
              <p className="text-[0.9375rem]">{t.rich("panel.previewHead",{name:patient.name,place:lugarDe(patient,tw),zone:zoneLabel(schedule.config.zone,ti),devices:selection.devices.map(id=>data.devices.find(d=>d.id===id)?.name).join(", ")||t("panel.none"),strong})}</p>
              {(!data.account.enabled||!data.patient.enabled)&&<p className={alert}>{t("panel.pausedNote")}</p>}
              {previewText.length?<ul className="list-disc space-y-1 pl-5 text-[0.9375rem]">{previewText.map((line,i)=><li key={i}>{line}</li>)}</ul>:<p className="text-[0.9375rem]">{t("panel.noOccasions")}</p>}
              <CareReader label={t("panel.listenReview")} enabled={enabled} sections={[{title:t("panel.aria"),lines:[patient.name,schedule.config.zone?t("panel.zoneLine",{zone:zoneLabel(schedule.config.zone,ti)}):"",...previewText]}]}/>
              <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#5446B5]" checked={reviewed} disabled={busy||Boolean(pending)} onChange={e=>setReviewed(e.target.checked)}/><span>{t("panel.reviewed")}</span></label>
            </div>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row"><button type="button" className="cuidado-btn-outline" onClick={()=>{setStep(1);setPreview(null);setReviewed(false)}}>{t("panel.backToWhat")}</button>{preview&&<button type="button" className="cuidado-btn flex-1" disabled={!enabled||!reviewed||busy||Boolean(pending)||noDevice||selection.devices.length===0} onClick={()=>void command({action:"selection",operationId:crypto.randomUUID(),expectedVersion:selectionVersion,reviewed:true,selection})}>{t("panel.confirm")}</button>}</div>
            {message&&!pending&&<button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy} onClick={()=>void chooseAgain()}>{t("panel.discardEdit")}</button>}
          </>}
        </fieldset>}
      </>}
    </div>}
    {data&&<details className={card}><summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("panel.statesSummary")}</summary>
      <p className={note}>{t("panel.statesNote")}</p>
      {!data.preferences.some(p=>p.enabled)&&<p className="text-care-muted">{t("panel.noneChosen")}</p>}
      {!data.jobs.length&&<p className="text-care-muted">{t("panel.noJobs")}</p>}
      <ul className="divide-y divide-care-line">{[...data.jobs].sort((a,b)=>a.at.localeCompare(b.at)).map(j=>{const s=schedules.find(s=>s.id===j.scheduleId);return <li key={j.id} className="space-y-1 py-3"><p className="font-medium">{t(`states.${j.state}`)}</p><p className="text-[0.9375rem]">{s?instructionLabel(s.source.content,s.source.professionalSource,ti,td):t("panel.scheduleFallback")} · {s?times(j.at,s.config.zone):j.at}{s?` · ${t("zoneTime",{zone:zoneLabel(s.config.zone,ti)})}`:""}</p><p className={note}>{data.devices.find(d=>d.id===j.deviceId)?.name||t("device.unlinked")}{j.reason?` · ${reason(j.reason)||t("reasons.changed")}`:""}</p><a className="cuidado-link inline-flex min-h-11 items-center" href={`/cuidado/avisos/${j.id}`}>{t("panel.openOccasion")}</a></li>})}</ul>
    </details>}
    <div className="flex flex-wrap gap-2"><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!enabled||busy} onClick={()=>{setPrepareAttempt(n=>n+1);void load()}}>{t("panel.refresh")}</button></div>
    <details className={card}><summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("panel.howSummary")}</summary>
    <div className="mt-2 space-y-3"><p className={note}>{reminderCopy("guide",locale,t)} {t("panel.howDetail")}</p>
    <CareReader label={t("panel.listenHow")} enabled={enabled} sections={[{title:t("panel.howTitle"),lines:[reminderCopy("guide",locale,t),t("panel.howGeneric"),t("panel.howSignOut")]}]}/></div></details>
  </section>
}
