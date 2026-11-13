"use client"
import { sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import * as Dialog from "@radix-ui/react-dialog"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { Schedule } from "@/lib/care/follow-up"
import { closureReason, dayInZone, shiftDay } from "@/lib/care/follow-up"
import { coordinationReadSchema, coordinationText, isCoordinationAction, type CoordinationCommand, type CoordinationRead } from "@/lib/care/coordination"
import { CareRequestError, useCareIO } from "./use-care-io"
import { CareReader } from "./care-reader"
import { InstructionSummary } from "./instruction-summary"
import { zoneLabel } from "./proto/habit-confirm"
import { lugarDe } from "@/lib/care/personal"
import { useFormat } from "@/lib/i18n/use-format"
type Props={patient:CarePatientSummary;enabled:boolean;onDenied:()=>void;schedule?:Schedule;title?:string}
export function CareCoordination({patient,enabled,onDenied,schedule,title}:Props) {
 const t=useTranslations("careNetwork"), ti=useTranslations("careInstructions"), tw=useTranslations("careWellbeing"), tc=useTranslations("common"), locale=useLocale(), f=useFormat()
 const stamp=(s:string,zone?:string)=>new Date(s).toLocaleString(locale,{timeZone:zone,dateStyle:"short",timeStyle:"short"})
 // Etiqueta de un evento de la historia: solo un código conocido se traduce (antes, uno desconocido no mostraba nada).
 const eventLabel=(a:string)=>isCoordinationAction(a)?t(`coordination.events.${a}`):""
 // «Hasta el … inclusive»: en español el día queda como siempre (AAAA-MM-DD); en inglés, con formatDay.
 const throughDay=(d:string)=>locale==="es-AR"?d:f.day(d)
 const io=useCareIO(`/api/care/circles/${patient.circleId}/coordination`,enabled,onDenied)
 const [data,setData]=useState<CoordinationRead|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("")
 const [action,setAction]=useState<CoordinationCommand["action"]|null>(null),[target,setTarget]=useState(""),[through,setThrough]=useState("")
 const [review,setReview]=useState<CoordinationCommand|null>(null),[pending,setPending]=useState<CoordinationCommand|null>(null),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(false)
 const [older,setOlder]=useState<CoordinationRead["history"]>([])
 const seq=useRef(0), live=useRef(true), opener=useRef<HTMLElement|null>(null)
 const query=schedule?`?schedule=${schedule.id}`:""
 const refresh=useCallback(async()=>{
  const token=++seq.current
  try {const d=coordinationReadSchema.parse(await io(query));if(live.current&&token===seq.current){setData(d);setError("");return d}}
  catch(e){if(live.current&&token===seq.current){setData(null);setError((e as Error).message)}}
 },[io,query])
 useEffect(()=>{const counter=seq;live.current=true;return()=>{live.current=false;counter.current++}},[])
 useEffect(()=>{const counter=seq;const t=setTimeout(()=>{if(enabled)void refresh()},0);const poll=setInterval(()=>{if(enabled&&!document.hidden)void refresh()},15000);return()=>{clearTimeout(t);clearInterval(poll);counter.current++}},[enabled,refresh])
 const self=data?.members.find(m=>m.self&&m.enabled),current=data?.schedules.find(s=>s.scheduleId===schedule?.id), state=current?.state
 const holder=state?.holder, proposal=state?.proposal
 // Later events repeat the same accepted period. Refresh its effective end in
 // already loaded pages too, e.g. when a handover closes a long-lived commitment.
 const ends=new Map((data?.history||[]).flatMap(e=>e.holder&&e.effectiveUntil?[[e.holder.acceptedAt,e.effectiveUntil] as const]:[]))
 const history=[...new Map([...older,...(data?.history||[])].map(e=>[e.version,e])).values()].map(e=>e.holder&&ends.has(e.holder.acceptedAt)?{...e,effectiveUntil:ends.get(e.holder.acceptedAt)!}:e).sort((a,b)=>b.version-a.version)
 // A poll can advance the first page while older pages stay open. Find any gap
 // before declaring the history complete; versions are consecutive and immutable.
 const before=history.find((e,i)=>e.version>1&&history[i+1]?.version!==e.version-1)?.version??null
 // Nombre y rol, sin identificadores internos (OBS-17).
 const memberLabel=(id:string)=>{const m=data?.members.find(m=>m.id===id);return m?`${m.name} · ${t(`coordination.roles.${m.role}`)}`:t("coordination.member")}
 const scope=state?coordinationText({t,ti,locale},state,schedule?.config.zone):""
 const open=(a:CoordinationCommand["action"])=>{opener.current=document.activeElement as HTMLElement;setAction(a);setTarget("");setThrough("");setReview(null);setPending(null);setConflict(false);setNotice("")}
 const lastDay=schedule?[shiftDay(dayInZone(schedule.config.zone),30),schedule.config.end].filter((d):d is string=>Boolean(d)).sort()[0]:""
 async function prepare(){
  if(!schedule||!action||!state)return
  if(["assume","propose"].includes(action)&&!through){setError(t("coordination.errors.chooseLastDay"));return}
  // The picker also stops at the organization's end; a typed day is checked before reviewing (HAL-16).
  if(["assume","propose"].includes(action)&&(through<dayInZone(schedule.config.zone)||through>lastDay)){setError(t("coordination.errors.invalidScope"));return}
  setBusy(true)
  const fresh=await refresh()
  if(live.current){
   setBusy(false)
   if(!fresh)return
   const v=fresh.schedules[0]?.state
   if(!v||v.version!==state.version){setConflict(true);setError(t("coordination.errors.changed"));return}
   if(["propose","handover"].includes(action)&&!fresh.members.some(m=>m.id===target&&m.enabled&&!m.self)){setError(t("coordination.errors.targetUnavailable"));return}
   setReview({operationId:crypto.randomUUID(),scheduleId:schedule.id,instructionId:schedule.instructionId,sourceVersion:schedule.sourceVersion,expectedVersion:v.version,reviewed:true,action,target:["propose","handover"].includes(action)?target:null,through:["assume","propose"].includes(action)?through:null})
   setConflict(false)
  }
 }
 async function submit(command:CoordinationCommand,receipt=false){
  setBusy(true);setError("");setPending(command)
  try {
   const r=await io(receipt?`?operation=${command.operationId}`:"",receipt?undefined:command)
   if(r.pending){setNotice(t("coordination.noReceipt"));return}
   setPending(null);setReview(null);setAction(null);setOlder([])
   setNotice(t("coordination.confirmed",{label:t(`coordination.events.${command.action}`),version:String(r.version)}))
   await refresh()
  } catch(e){if(live.current){setError((e as Error).message);if(e instanceof CareRequestError&&e.status>=400&&e.status<500){setPending(null);setConflict(true)}}}
  finally{if(live.current)setBusy(false)}
 }
 if(!enabled)return null
 const reviewLines=review&&schedule?[patient.name+" · "+lugarDe(patient,tw),t(`coordination.actions.${review.action}`),t("coordination.review.source",{version:String(schedule.sourceVersion),zone:zoneLabel(schedule.config.zone,ti)}),review.target?t("coordination.review.recipient",{member:memberLabel(review.target)}):t("coordination.review.ownAccount"),`${schedule.config.end?t("coordination.review.periodRange",{start:f.day(schedule.config.start),end:f.day(schedule.config.end)}):t("coordination.review.periodOpen",{start:f.day(schedule.config.start)})} ${schedule.closedAt?t("coordination.review.closing",{when:sentence(stamp(schedule.closedAt,schedule.config.zone))}):""}`,
    review.through?t("coordination.review.through",{date:throughDay(review.through)}):
    review.action==="resign"?t("coordination.review.resign"):
    ["reject","cancel"].includes(review.action)?t("coordination.review.endProposal"):
    review.action==="handover"?t("coordination.review.handover"):
    t("coordination.review.accept"),scope,t("coordination.review.footer")]:[]
 const btn="min-h-11 px-4 text-[0.9375rem]", note="text-[0.9375rem] text-care-muted", alert="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]"
 const until=(v:string)=>new Date(v).toLocaleDateString(locale,{timeZone:schedule?.config.zone,day:"numeric",month:"long"})
 return <section className={schedule?"space-y-3 py-3":"cuidado-card space-y-4 p-5"} id={schedule?`org-${schedule.id}`:"integrantes"} aria-label={schedule?t("coordination.sectionLabel",{title:title??t("coordination.routine")}):t("coordination.membersLabel")}>
  {schedule?<h3 className="care-literal font-medium">{title??t("coordination.routineTitle")}</h3>:<h2 className="text-[1.0625rem] font-medium">{t("coordination.whoCares",{name:patient.name.split(/\s+/)[0]})}</h2>}
  {error&&<p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{error}</p>}
  {notice&&<p role="status" className="rounded-2xl bg-care-green-soft p-3 text-[0.9375rem]">{notice}</p>}
  {!data&&!error&&<div className="cuidado-skel h-10" aria-hidden="true"/>}
  {!data&&error&&<button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>void refresh()}>{t("coordination.check")}</button>}
  {data&&<>
   {!schedule&&<>
    <ul className="divide-y divide-care-line">{data.members.map(m=><li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><p className="font-medium">{m.name}{m.self&&<span className="font-normal text-care-muted"> · {t("coordination.you")}</span>}{!m.enabled&&<span className="font-normal text-care-muted"> · {t("coordination.unavailable")}</span>}</p><span className={`cuidado-tag ${m.role==="patient"?"bg-care-purple-soft text-care-purple-ink":"bg-care-rose-soft text-care-rose-ink"}`}>{t(`coordination.roles.${m.role}`)}</span></li>)}</ul>
    <p className={note}>{t("coordination.membersNote",{name:patient.name,place:lugarDe(patient,tw)})}</p>
    <h3 className="font-medium">{t("coordination.proposalsForYou")}</h3>
    {data.schedules.filter(s=>s.state.proposal?.target===self?.id).map(s=><p key={s.scheduleId}><a className={`cuidado-btn-outline ${btn}`} href={`#org-${s.scheduleId}`}>{t("coordination.reviewProposal")}</a></p>)}
    {!data.schedules.some(s=>s.state.proposal?.target===self?.id)&&<p className="text-care-muted">{t("coordination.noProposals")}</p>}
   </>}
   {schedule&&state&&<>
    <p>{holder?t("coordination.holderUntil",{name:holder.name,date:until(holder.until)}):t("coordination.nobody")}</p>
    {holder&&<p className={note}>{t("coordination.holderDetail",{accepted:sentence(stamp(holder.acceptedAt,schedule.config.zone)),since:stamp(holder.since,schedule.config.zone),until:stamp(holder.until,schedule.config.zone)})}</p>}
    {proposal&&<p className={alert}>{[t("coordination.proposalTo",{handover:proposal.handover?"yes":"no",member:memberLabel(proposal.target)}),proposal.target===self?.id?t("coordination.pendingYours"):t("coordination.notYetAccepted"),holder?t("coordination.holderWaits",{name:holder.name}):t("coordination.nobodyAccepted"),t("coordination.proposalEnds",{until:stamp(proposal.until,schedule.config.zone),expires:sentence(stamp(proposal.expires,schedule.config.zone))})].join(" ")}</p>}
    {state.reason&&<p className={alert}>{closureReason(state.reason,ti)}</p>}
    <div className="flex flex-wrap gap-2">
     {state.available&&!holder&&!proposal&&<><button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>open("assume")}>{t("coordination.buttons.assume")}</button><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!data.members.some(m=>m.enabled&&!m.self)} onClick={()=>open("propose")}>{t("coordination.buttons.propose")}</button></>}
     {holder?.member===self?.id&&<><button type="button" className={`cuidado-btn-outline ${btn}`} disabled={!!proposal||!data.members.some(m=>m.enabled&&!m.self)} onClick={()=>open("handover")}>{t("coordination.buttons.handover")}</button><button type="button" className={`cuidado-btn-ghost ${btn}`} onClick={()=>open("resign")}>{t("coordination.buttons.resign")}</button></>}
     {proposal?.target===self?.id&&<><button type="button" className={`cuidado-btn ${btn}`} onClick={()=>open("accept")}>{t("coordination.buttons.accept")}</button><button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>open("reject")}>{t("coordination.buttons.reject")}</button></>}
     {proposal?.proposer===self?.id&&<button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>open("cancel")}>{t("coordination.buttons.cancel")}</button>}
    </div>
    <details><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem]">{t("coordination.history.title")}</summary>
     <div className="space-y-3 pt-1">
      <p className={note}>{t("coordination.history.note")} {schedule.config.mode==="conditional"&&t("coordination.history.conditional")}</p>
      <CareReader sections={[{title:t("coordination.history.readerTitle"),lines:[scope]}]} label={t("coordination.history.listen")} enabled={enabled}/>
      <ul className="space-y-2">{history.map(e=><li key={e.version} className="rounded-2xl bg-care-bg2 p-3"><p className="font-medium">{t("coordination.history.version",{label:eventLabel(e.action),version:String(e.version)})}</p><p className={note}>{e.name} · {stamp(e.at,schedule.config.zone)}</p>{e.holder&&<p className="text-[0.9375rem]">{t("coordination.history.accepted",{name:e.holder.name,since:stamp(e.holder.since,schedule.config.zone),end:stamp(e.effectiveUntil||e.holder.until,schedule.config.zone)})}</p>}{e.proposal&&<p className="text-[0.9375rem]">{t("coordination.history.proposed",{name:e.proposal.name,expires:sentence(stamp(e.proposal.expires,schedule.config.zone))})}</p>}</li>)}</ul>
      {!data.history.length&&<p className="text-care-muted">{t("coordination.history.empty")}</p>}
      {before!==null&&<><p className={note}>{t("coordination.history.more")}</p><button type="button" className={`cuidado-btn-outline ${btn}`} onClick={async()=>{try{const d=coordinationReadSchema.parse(await io(query+`&before=${before}`));setOlder(v=>[...new Map([...v,...d.history].map(e=>[e.version,e])).values()])}catch(e){setError((e as Error).message)}}}>{t("coordination.history.loadMore")}</button></>}
      <p className={note}>{t("coordination.history.logNote")}</p>
     </div>
    </details>
   </>}
  </>}
  <Dialog.Root open={!!action} onOpenChange={open=>{if(!open&&!busy&&!pending){setAction(null);setReview(null);setConflict(false)}}}>
   <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-[#2a214866]"/><Dialog.Content onCloseAutoFocus={e=>{e.preventDefault();opener.current?.focus()}} className="cuidado-dialog fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto p-6" aria-describedby="coordination-description">
    <Dialog.Title className="text-[1.375rem]">{action?(title?t("coordination.dialog.titleWith",{action:t(`coordination.actions.${action}`),title}):t(`coordination.actions.${action}`)):t("coordination.dialog.title")}</Dialog.Title>
    <Dialog.Description id="coordination-description" className="text-care-muted">{t("coordination.dialog.description",{name:patient.name,place:lugarDe(patient,tw)})}</Dialog.Description>
    {data&&schedule&&<details><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem]">{t("coordination.dialog.instruction")}</summary><InstructionSummary content={schedule.source.content} revision={schedule.source}/></details>}
    {error&&<p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!data?<p>{t("coordination.dialog.wait")}</p>:<>
    {review?<div className="space-y-2 rounded-2xl bg-care-bg2 p-4 text-[0.9375rem]"><CareReader sections={[{title:t("coordination.dialog.reviewTitle"),lines:reviewLines}]} label={t("coordination.dialog.listen")} enabled={enabled}/>{reviewLines.map((line,i)=><p key={i}>{line}</p>)}</div>:<div className="space-y-4">
     {action&&["propose","handover"].includes(action)&&<div><label className="cuidado-label" htmlFor="coord-target">{t("coordination.dialog.target")}</label><select id="coord-target" className="cuidado-field" value={target} onChange={e=>setTarget(e.target.value)}><option value="">{t("coordination.dialog.chooseTarget")}</option>{data.members.filter(m=>!m.self&&(m.enabled||m.id===target)).map(m=><option key={m.id} value={m.id} disabled={!m.enabled}>{memberLabel(m.id)}{!m.enabled?` · ${t("coordination.dialog.targetUnavailable")}`:""}</option>)}</select></div>}
     {action&&["assume","propose"].includes(action)&&schedule&&<div><label className="cuidado-label" htmlFor="coord-through">{t("coordination.dialog.lastDay")}</label><input id="coord-through" className="cuidado-field num" style={{maxWidth:"12rem"}} type="date" value={through} min={dayInZone(schedule.config.zone)} max={lastDay} aria-describedby="coord-through-ayuda" onChange={e=>setThrough(e.target.value)}/><p id="coord-through-ayuda" className="cuidado-hint mt-1.5">{t("coordination.dialog.lastDayHint",{zone:zoneLabel(schedule.config.zone,ti)})}</p></div>}
     <p className="text-[0.9375rem]">{scope}</p>{action==="resign"&&<p className={alert}>{t("coordination.dialog.resignAlert")}</p>}
    </div>}
    <div className="flex flex-col gap-2">
     {!review&&<button type="button" className="cuidado-btn w-full" disabled={busy} onClick={()=>void prepare()}>{t("coordination.dialog.review")}</button>}
     {review&&!pending&&!conflict&&<button type="button" className="cuidado-btn w-full" disabled={busy} onClick={()=>void submit(review)}>{action==="accept"?t("coordination.dialog.confirmAccept"):`${t("coordination.dialog.confirm")} `}</button>}
     {pending&&<><button type="button" className="cuidado-btn w-full" disabled={busy} onClick={()=>void submit(pending,true)}>{t("coordination.dialog.checkReceipt")}</button><button type="button" className="cuidado-btn-outline w-full" disabled={busy} onClick={()=>void submit(pending)}>{t("coordination.dialog.retrySame")}</button></>}
     {review&&!pending&&<button type="button" className="cuidado-btn-outline w-full" disabled={busy} onClick={()=>{setReview(null);setConflict(false)}}>{t("coordination.dialog.reviewAgain")}</button>}
    </div></>}
    <Dialog.Close asChild><button type="button" className="cuidado-btn-outline w-full" disabled={busy||!!pending}>{tc("ui.close")}</button></Dialog.Close>
   </Dialog.Content></Dialog.Portal>
  </Dialog.Root>
 </section>
}
