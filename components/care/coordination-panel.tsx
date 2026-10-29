"use client"
import { careDate, sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { Schedule } from "@/lib/care/follow-up"
import { closureReason, dayInZone, shiftDay } from "@/lib/care/follow-up"
import { coordinationActionLabels, coordinationLabels, coordinationReadSchema, coordinationText, type CoordinationCommand, type CoordinationRead } from "@/lib/care/coordination"
import { CareRequestError, useCareIO } from "./use-care-io"
import { CareReader } from "./care-reader"
import { InstructionSummary } from "./instruction-summary"
import { zoneLabel } from "./proto/habit-confirm"
import { lugarDe } from "@/lib/care/personal"
type Props={patient:CarePatientSummary;enabled:boolean;onDenied:()=>void;schedule?:Schedule;title?:string}
const stamp=(s:string,zone?:string)=>new Date(s).toLocaleString("es-AR",{timeZone:zone,dateStyle:"short",timeStyle:"short"})
export function CareCoordination({patient,enabled,onDenied,schedule,title}:Props) {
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
 const memberLabel=(id:string)=>{const m=data?.members.find(m=>m.id===id);return m?`${m.name} · ${m.role==="patient"?"Paciente":"Cuida"}`:"Integrante"}
 const scope=state?coordinationText(state,schedule?.config.zone):""
 const open=(a:CoordinationCommand["action"])=>{opener.current=document.activeElement as HTMLElement;setAction(a);setTarget("");setThrough("");setReview(null);setPending(null);setConflict(false);setNotice("")}
 const lastDay=schedule?[shiftDay(dayInZone(schedule.config.zone),30),schedule.config.end].filter((d):d is string=>Boolean(d)).sort()[0]:""
 async function prepare(){
  if(!schedule||!action||!state)return
  if(["assume","propose"].includes(action)&&!through){setError("Elegí el último día del compromiso antes de revisarlo.");return}
  // The picker also stops at the organization's end; a typed day is checked before reviewing (HAL-16).
  if(["assume","propose"].includes(action)&&(through<dayInZone(schedule.config.zone)||through>lastDay)){setError("Elegí un último día dentro de los próximos 31 días y del período de la organización.");return}
  setBusy(true)
  const fresh=await refresh()
  if(live.current){
   setBusy(false)
   if(!fresh)return
   const v=fresh.schedules[0]?.state
   if(!v||v.version!==state.version){setConflict(true);setError("Cambió la coordinación. Revisá el estado actualizado antes de continuar.");return}
   if(["propose","handover"].includes(action)&&!fresh.members.some(m=>m.id===target&&m.enabled&&!m.self)){setError("La persona elegida no está disponible. Tu selección se conserva para revisarla.");return}
   setReview({operationId:crypto.randomUUID(),scheduleId:schedule.id,instructionId:schedule.instructionId,sourceVersion:schedule.sourceVersion,expectedVersion:v.version,reviewed:true,action,target:["propose","handover"].includes(action)?target:null,through:["assume","propose"].includes(action)?through:null})
   setConflict(false)
  }
 }
 async function submit(command:CoordinationCommand,receipt=false){
  setBusy(true);setError("");setPending(command)
  try {
   const r=await io(receipt?`?operation=${command.operationId}`:"",receipt?undefined:command)
   if(r.pending){setNotice("Todavía no hay recibo confirmado. Podés reintentar la misma operación.");return}
   setPending(null);setReview(null);setAction(null);setOlder([])
   setNotice(`${coordinationLabels[command.action]}. Operación confirmada, versión ${r.version}. La vigencia actual se consulta abajo.`)
   await refresh()
  } catch(e){if(live.current){setError((e as Error).message);if(e instanceof CareRequestError&&e.status>=400&&e.status<500){setPending(null);setConflict(true)}}}
  finally{if(live.current)setBusy(false)}
 }
 if(!enabled)return null
 const reviewLines=review&&schedule?[patient.name+" · "+lugarDe(patient),coordinationActionLabels[review.action],`Fuente exacta v${schedule.sourceVersion}. Hora de ${zoneLabel(schedule.config.zone)}.`,review.target?`Destinatario: ${memberLabel(review.target)}`:"Acción de tu propia cuenta.",`Organización desde el ${careDate(schedule.config.start)}${schedule.config.end?` hasta el ${careDate(schedule.config.end)} inclusive`:"; fin no informado"}. ${schedule.closedAt?`Cierre previsto: ${sentence(stamp(schedule.closedAt,schedule.config.zone))}`:""}`,
    review.through?`Hasta el ${review.through} inclusive, o el cierre efectivo si ocurre antes. Comienza al aceptar; nunca antes del inicio de la organización.`:
    review.action==="resign"?"Al confirmar quedará sin responsable y terminará el relevo pendiente.":
    ["reject","cancel"].includes(review.action)?"La propuesta terminará. Si hay un responsable aceptado, conserva su compromiso hasta el fin de su vigencia.":
    review.action==="handover"?"Continuás a cargo mientras espera, hasta el fin de tu vigencia. Solo la aceptación de la otra persona hace efectivo el relevo.":
    "Al confirmar aceptás el compromiso hasta el límite indicado en la propuesta. Su vigencia empieza al aceptar o al inicio de la organización si es posterior. La responsabilidad anterior, si existe, termina al aceptar.",scope,"Proponer no significa aceptar. Registrar un resultado conserva su autor real. No se activan avisos."]:[]
 const btn="min-h-11 px-4 text-[0.9375rem]", note="text-[0.9375rem] text-care-muted", alert="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]"
 const until=(v:string)=>new Date(v).toLocaleDateString("es-AR",{timeZone:schedule?.config.zone,day:"numeric",month:"long"})
 return <section className={schedule?"space-y-3 py-3":"cuidado-card space-y-4 p-5"} id={schedule?`org-${schedule.id}`:"integrantes"} aria-label={schedule?`Quién se ocupa: ${title??"organización"}`:"Integrantes y propuestas"}>
  {schedule?<h3 className="care-literal font-medium">{title??"Organización"}</h3>:<h2 className="text-[1.0625rem] font-medium">Quiénes cuidan a {patient.name.split(/\s+/)[0]}</h2>}
  {error&&<p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{error}</p>}
  {notice&&<p role="status" className="rounded-2xl bg-care-green-soft p-3 text-[0.9375rem]">{notice}</p>}
  {!data&&!error&&<div className="cuidado-skel h-10" aria-hidden="true"/>}
  {!data&&error&&<button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>void refresh()}>Consultar coordinación</button>}
  {data&&<>
   {!schedule&&<>
    <ul className="divide-y divide-care-line">{data.members.map(m=><li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><p className="font-medium">{m.name}{m.self&&<span className="font-normal text-care-muted"> · vos</span>}{!m.enabled&&<span className="font-normal text-care-muted"> · no disponible</span>}</p><span className={`cuidado-tag ${m.role==="patient"?"bg-care-purple-soft text-care-purple-ink":"bg-care-rose-soft text-care-rose-ink"}`}>{m.role==="patient"?"Paciente":"Cuida"}</span></li>)}</ul>
    <p className={note}>{patient.name} · {lugarDe(patient)}. Para sumar a otro familiar usá «Invitar a un familiar». Proponer una responsabilidad no agrega integrantes.</p>
    <h3 className="font-medium">Propuestas para vos</h3>
    {data.schedules.filter(s=>s.state.proposal?.target===self?.id).map(s=><p key={s.scheduleId}><a className={`cuidado-btn-outline ${btn}`} href={`#org-${s.scheduleId}`}>Revisar la propuesta</a></p>)}
    {!data.schedules.some(s=>s.state.proposal?.target===self?.id)&&<p className="text-care-muted">No tenés propuestas pendientes.</p>}
   </>}
   {schedule&&state&&<>
    <p>{holder?`Se ocupa ${holder.name} hasta el ${until(holder.until)}.`:"Nadie se ocupa todavía."}</p>
    {holder&&<p className={note}>Aceptó {sentence(stamp(holder.acceptedAt,schedule.config.zone))} Vigencia desde {stamp(holder.since,schedule.config.zone)} hasta {stamp(holder.until,schedule.config.zone)} (fin exclusivo).</p>}
    {proposal&&<p className={alert}>{proposal.handover?"Relevo pendiente":"Propuesto"} a {memberLabel(proposal.target)}. {proposal.target===self?.id?"Pendiente de tu aceptación.":"Todavía no aceptó."} {holder?`${holder.name} sigue a cargo mientras espera, hasta el fin de su vigencia.`:"Nadie aceptó todavía."} El compromiso propuesto termina {stamp(proposal.until,schedule.config.zone)} (fin exclusivo). La propuesta vence {sentence(stamp(proposal.expires,schedule.config.zone))}</p>}
    {state.reason&&<p className={alert}>{closureReason(state.reason)}</p>}
    <div className="flex flex-wrap gap-2">
     {state.available&&!holder&&!proposal&&<><button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>open("assume")}>Asumir</button><button type="button" className={`cuidado-btn-ghost ${btn}`} disabled={!data.members.some(m=>m.enabled&&!m.self)} onClick={()=>open("propose")}>Proponer a otra persona</button></>}
     {holder?.member===self?.id&&<><button type="button" className={`cuidado-btn-outline ${btn}`} disabled={!!proposal||!data.members.some(m=>m.enabled&&!m.self)} onClick={()=>open("handover")}>Pedir relevo</button><button type="button" className={`cuidado-btn-ghost ${btn}`} onClick={()=>open("resign")}>Dejar de ocuparme</button></>}
     {proposal?.target===self?.id&&<><button type="button" className={`cuidado-btn ${btn}`} onClick={()=>open("accept")}>Revisar y aceptar</button><button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>open("reject")}>Rechazar propuesta</button></>}
     {proposal?.proposer===self?.id&&<button type="button" className={`cuidado-btn-outline ${btn}`} onClick={()=>open("cancel")}>Cancelar propuesta</button>}
    </div>
    <details><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem]">Historia y detalles</summary>
     <div className="space-y-3 pt-1">
      <p className={note}>Ocuparse es un compromiso desde la aceptación, no prueba de quién realizó físicamente una acción ni de lectura completa. Para un día sin hora, no se atribuye retrospectivamente el día entero. El responsable actual no se asigna al pasado. Los períodos terminan también al renunciar, aceptar un relevo, perder acceso o cerrarse la fuente. {schedule.config.mode==="conditional"&&"Coordina esta pauta condicional; no genera obligaciones periódicas."}</p>
      <CareReader sections={[{title:"Coordinación",lines:[scope]}]} label="Escuchar coordinación" enabled={enabled}/>
      <ul className="space-y-2">{history.map(e=><li key={e.version} className="rounded-2xl bg-care-bg2 p-3"><p className="font-medium">{coordinationLabels[e.action]} · versión {e.version}</p><p className={note}>{e.name} · {stamp(e.at,schedule.config.zone)}</p>{e.holder&&<p className="text-[0.9375rem]">Aceptado por {e.holder.name} desde {stamp(e.holder.since,schedule.config.zone)}, fin efectivo {stamp(e.effectiveUntil||e.holder.until,schedule.config.zone)} (exclusivo).</p>}{e.proposal&&<p className="text-[0.9375rem]">Propuesto a {e.proposal.name}; vencimiento {sentence(stamp(e.proposal.expires,schedule.config.zone))} No implica aceptación.</p>}</li>)}</ul>
      {!data.history.length&&<p className="text-care-muted">Todavía no hay transiciones.</p>}
      {before!==null&&<><p className={note}>Hay transiciones anteriores por cargar.</p><button type="button" className={`cuidado-btn-outline ${btn}`} onClick={async()=>{try{const d=coordinationReadSchema.parse(await io(query+`&before=${before}`));setOlder(v=>[...new Map([...v,...d.history].map(e=>[e.version,e])).values()])}catch(e){setError((e as Error).message)}}}>Ver historia anterior</button></>}
      <p className={note}>Lo registrado conserva «Registró», su fecha y sus correcciones. «Se ocupa» y «Registró» son datos distintos: sin registro no significa incumplimiento de la persona responsable.</p>
     </div>
    </details>
   </>}
  </>}
  <Dialog.Root open={!!action} onOpenChange={open=>{if(!open&&!busy&&!pending){setAction(null);setReview(null);setConflict(false)}}}>
   <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-50 bg-[#2a214866]"/><Dialog.Content onCloseAutoFocus={e=>{e.preventDefault();opener.current?.focus()}} className="cuidado-dialog fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto p-6" aria-describedby="coordination-description">
    <Dialog.Title className="text-[1.375rem]">{action?`${coordinationActionLabels[action]}${title?` «${title}»`:""}`:"Coordinación"}</Dialog.Title>
    <Dialog.Description id="coordination-description" className="text-care-muted">{patient.name} · {lugarDe(patient)}. Revisá antes de confirmar. Cerrar no guarda.</Dialog.Description>
    {data&&schedule&&<details><summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem]">Pauta de esta organización</summary><InstructionSummary content={schedule.source.content} revision={schedule.source}/></details>}
    {error&&<p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!data?<p>Esperá a que se compruebe la coordinación.</p>:<>
    {review?<div className="space-y-2 rounded-2xl bg-care-bg2 p-4 text-[0.9375rem]"><CareReader sections={[{title:"Revisión de responsabilidad",lines:reviewLines}]} label="Escuchar propuesta" enabled={enabled}/>{reviewLines.map((line,i)=><p key={i}>{line}</p>)}</div>:<div className="space-y-4">
     {action&&["propose","handover"].includes(action)&&<div><label className="cuidado-label" htmlFor="coord-target">Integrante destinatario</label><select id="coord-target" className="cuidado-field" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Elegí una persona habilitada</option>{data.members.filter(m=>!m.self&&(m.enabled||m.id===target)).map(m=><option key={m.id} value={m.id} disabled={!m.enabled}>{memberLabel(m.id)}{!m.enabled?" · No disponible":""}</option>)}</select></div>}
     {action&&["assume","propose"].includes(action)&&schedule&&<div><label className="cuidado-label" htmlFor="coord-through">Último día inclusive</label><input id="coord-through" className="cuidado-field num" style={{maxWidth:"12rem"}} type="date" value={through} min={dayInZone(schedule.config.zone)} max={lastDay} aria-describedby="coord-through-ayuda" onChange={e=>setThrough(e.target.value)}/><p id="coord-through-ayuda" className="cuidado-hint mt-1.5">Hasta 30 días desde hoy · hora de {zoneLabel(schedule.config.zone)}. Empieza al aceptar.</p></div>}
     <p className="text-[0.9375rem]">{scope}</p>{action==="resign"&&<p className={alert}>Dejarás de estar a cargo ahora, sin reemplazo. También termina cualquier relevo pendiente.</p>}
    </div>}
    <div className="flex flex-col gap-2">
     {!review&&<button type="button" className="cuidado-btn w-full" disabled={busy} onClick={()=>void prepare()}>Revisar</button>}
     {review&&!pending&&!conflict&&<button type="button" className="cuidado-btn w-full" disabled={busy} onClick={()=>void submit(review)}>Confirmar {action==="accept"?"aceptación":""}</button>}
     {pending&&<><button type="button" className="cuidado-btn w-full" disabled={busy} onClick={()=>void submit(pending,true)}>Consultar recibo</button><button type="button" className="cuidado-btn-outline w-full" disabled={busy} onClick={()=>void submit(pending)}>Reintentar misma operación</button></>}
     {review&&!pending&&<button type="button" className="cuidado-btn-outline w-full" disabled={busy} onClick={()=>{setReview(null);setConflict(false)}}>Volver a revisar</button>}
    </div></>}
    <Dialog.Close asChild><button type="button" className="cuidado-btn-outline w-full" disabled={busy||!!pending}>Cerrar</button></Dialog.Close>
   </Dialog.Content></Dialog.Portal>
  </Dialog.Root>
 </section>
}
