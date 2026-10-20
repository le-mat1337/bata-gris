"use client"
import { sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { Schedule } from "@/lib/care/follow-up"
import { closureReason, dayInZone, shiftDay } from "@/lib/care/follow-up"
import { coordinationActionLabels, coordinationLabels, coordinationReadSchema, coordinationText, type CoordinationCommand, type CoordinationRead } from "@/lib/care/coordination"
import { CareRequestError, useCareIO } from "./use-care-io"
import { CareReader } from "./care-reader"
import { InstructionSummary } from "./instruction-summary"
type Props={patient:CarePatientSummary;enabled:boolean;onDenied:()=>void;schedule?:Schedule}
const stamp=(s:string,zone?:string)=>new Date(s).toLocaleString("es-AR",{timeZone:zone,dateStyle:"short",timeStyle:"short"})
export function CareCoordination({patient,enabled,onDenied,schedule}:Props) {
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
 const memberLabel=(id:string)=>{const m=data?.members.find(m=>m.id===id);return m?`${m.name} · ${m.role==="patient"?"Paciente":"Cuidador/a"} · vínculo ${m.id.slice(0,8)}`:id}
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
 const reviewLines=review&&schedule?[patient.name+" · "+patient.hospitalName,coordinationActionLabels[review.action],`Fuente exacta v${schedule.sourceVersion}. Zona ${schedule.config.zone}.`,review.target?`Destinatario: ${memberLabel(review.target)}`:"Acción de tu propia cuenta.",`Organización desde ${schedule.config.start}${schedule.config.end?` hasta ${schedule.config.end} inclusive`:"; fin no informado"}. ${schedule.closedAt?`Cierre previsto: ${sentence(stamp(schedule.closedAt,schedule.config.zone))}`:""}`,
    review.through?`Hasta el ${review.through} inclusive, o el cierre efectivo si ocurre antes. Comienza al aceptar; nunca antes del inicio de la organización.`:
    review.action==="resign"?"Al confirmar quedará sin responsable y terminará el relevo pendiente.":
    ["reject","cancel"].includes(review.action)?"La propuesta terminará. Si hay un responsable aceptado, conserva su compromiso hasta el fin de su vigencia.":
    review.action==="handover"?"Continuás a cargo mientras espera, hasta el fin de tu vigencia. Solo la aceptación de la otra persona hace efectivo el relevo.":
    "Al confirmar aceptás el compromiso hasta el límite indicado en la propuesta. Su vigencia empieza al aceptar o al inicio de la organización si es posterior. La responsabilidad anterior, si existe, termina al aceptar.",scope,"Proponer no significa aceptar. Registrar un resultado conserva su autor real. No se activan avisos."]:[]
 return <section className="care-card care-coordination" id={schedule?undefined:"integrantes"} aria-label={schedule?"Coordinación de esta organización":"Integrantes y propuestas"}>
  <h2>{schedule?"Quién se ocupa de esta organización":"Integrantes del círculo"}</h2>
  {error&&<p role="alert" className="care-alert">{error}</p>}
  {notice&&<p role="status" className="care-alert">{notice}</p>}
  {!data&&<button className="care-btn care-btn-outline" onClick={()=>void refresh()}>Consultar coordinación</button>}
  {data&&<>
   {!schedule&&<><p>{patient.name} · {patient.hospitalName}. Estos vínculos cuidan a esta persona; no son el selector de pacientes.</p>
    <ul>{data.members.map(m=><li key={m.id}>{memberLabel(m.id)}{m.self?" · Vos":""} · {m.enabled?"Habilitado":"No disponible"}</li>)}</ul>
    <p>Solo administración habilita accesos. Proponer una responsabilidad no agrega integrantes.</p>
    <h3>Propuestas pendientes de tu aceptación</h3>
    {data.schedules.filter(s=>s.state.proposal?.target===self?.id).map(s=><p key={s.scheduleId}><a className="care-btn care-btn-outline" href={`/cuidado/${patient.circleId}?schedule=${s.scheduleId}#seguimiento`}>Revisar propuesta · organización {s.scheduleId.slice(0,8)}</a></p>)}
    {!data.schedules.some(s=>s.state.proposal?.target===self?.id)&&<p>No tenés propuestas pendientes.</p>}
    <a className="care-btn care-btn-outline" href="#seguimiento">Repartir acciones en Hábitos de seguimiento</a>
   </>}
   {schedule&&state&&<>
    <p>{holder?`Se ocupa ${memberLabel(holder.member)}. Aceptó ${sentence(stamp(holder.acceptedAt,schedule.config.zone))} Vigencia desde ${stamp(holder.since,schedule.config.zone)} hasta ${stamp(holder.until,schedule.config.zone)} (fin exclusivo).`:"Sin responsable."}</p>
    {proposal&&<p className="care-alert">{proposal.handover?"Relevo pendiente":"Propuesto"} a {memberLabel(proposal.target)}. {proposal.target===self?.id?"Pendiente de tu aceptación.":"Todavía no aceptó."} {holder?`${holder.name} sigue a cargo mientras espera, hasta el fin de su vigencia.`:"Nadie aceptó todavía."} El compromiso propuesto termina {stamp(proposal.until,schedule.config.zone)} (fin exclusivo). La propuesta vence {sentence(stamp(proposal.expires,schedule.config.zone))}</p>}
    {state.reason&&<p className="care-alert">{closureReason(state.reason)}</p>}
    <p className="care-note">Responsabilidad por organización, desde la aceptación. No acredita realización ni lectura completa. Para un día sin hora, no se atribuye retrospectivamente el día entero. {schedule.config.mode==="conditional"&&"Coordina esta pauta condicional; no genera obligaciones periódicas."}</p>
    <CareReader sections={[{title:"Coordinación",lines:[scope]}]} label="Escuchar coordinación" enabled={enabled}/>
    <div className="care-actions">
     {state.available&&!holder&&!proposal&&<><button className="care-btn care-btn-outline" onClick={()=>open("assume")}>Asumir para mí</button><button className="care-btn care-btn-outline" disabled={!data.members.some(m=>m.enabled&&!m.self)} onClick={()=>open("propose")}>Proponer a otra persona</button></>}
     {holder?.member===self?.id&&<><button className="care-btn care-btn-outline" disabled={!!proposal||!data.members.some(m=>m.enabled&&!m.self)} onClick={()=>open("handover")}>Pedir relevo</button><button className="care-btn care-btn-outline" onClick={()=>open("resign")}>Renunciar sin reemplazo</button></>}
     {proposal?.target===self?.id&&<><button className="care-btn" onClick={()=>open("accept")}>Revisar y aceptar</button><button className="care-btn care-btn-outline" onClick={()=>open("reject")}>Rechazar propuesta</button></>}
     {proposal?.proposer===self?.id&&<button className="care-btn care-btn-outline" onClick={()=>open("cancel")}>Cancelar propuesta</button>}
    </div>
    <details><summary>Historia de coordinación</summary><p>Compromisos y cambios, no prueba de quién realizó físicamente una acción. El responsable actual no se asigna al pasado. Los períodos terminan también al renunciar, aceptar un relevo, perder acceso o cerrarse la fuente.</p>
     {history.map(e=><article key={e.version} className="care-alert"><strong>{coordinationLabels[e.action]} · v{e.version}</strong><p>{e.name} · vínculo {e.actor.slice(0,8)} · {stamp(e.at,schedule.config.zone)}</p>{e.holder&&<p>Aceptado por {e.holder.name} desde {stamp(e.holder.since,schedule.config.zone)}, fin efectivo {stamp(e.effectiveUntil||e.holder.until,schedule.config.zone)} (exclusivo).</p>}{e.proposal&&<p>Propuesto a {e.proposal.name}; vencimiento {sentence(stamp(e.proposal.expires,schedule.config.zone))} No implica aceptación.</p>}</article>)}
     {!data.history.length&&<p>Todavía no hay transiciones.</p>}
     {before!==null&&<><p>Hay transiciones anteriores por cargar.</p><button className="care-btn care-btn-outline" onClick={async()=>{try{const d=coordinationReadSchema.parse(await io(query+`&before=${before}`));setOlder(v=>[...new Map([...v,...d.history].map(e=>[e.version,e])).values()])}catch(e){setError((e as Error).message)}}}>Ver historia anterior</button></>}
    </details>
    <p className="care-note">Los resultados de abajo conservan “Registró”, su fecha y sus correcciones. Se ocupa y Registró son datos distintos. Sin registro no significa incumplimiento de la persona responsable.</p>
    <a href="#recordatorios">Revisar mis recordatorios personales</a> · <a href="#novedades">Agregar una observación compartida</a>
   </>}
  </>}
  <Dialog.Root open={!!action} onOpenChange={open=>{if(!open&&!busy&&!pending){setAction(null);setReview(null);setConflict(false)}}}>
   <Dialog.Portal><Dialog.Overlay className="care-modal-overlay"/><Dialog.Content onCloseAutoFocus={e=>{e.preventDefault();opener.current?.focus()}} className="care-modal care-coordination-modal" aria-describedby="coordination-description">
    <Dialog.Title>{action?coordinationActionLabels[action]:"Coordinación"}</Dialog.Title>
    <Dialog.Description id="coordination-description">{patient.name} · {patient.hospitalName}. Revisá antes de confirmar. Cerrar no guarda.</Dialog.Description>
    {data&&schedule&&<InstructionSummary content={schedule.source.content} revision={schedule.source}/>}
    {error&&<p role="alert" className="care-alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!data?<p>Esperá a que se compruebe la coordinación.</p>:<>
    {review?<><CareReader sections={[{title:"Revisión de responsabilidad",lines:reviewLines}]} label="Escuchar propuesta" enabled={enabled}/>{reviewLines.map((line,i)=><p key={i}>{line}</p>)}</>:<>
     {action&&["propose","handover"].includes(action)&&<label>Integrante destinatario<select aria-label="Integrante destinatario" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Elegí una persona habilitada</option>{data.members.filter(m=>!m.self&&(m.enabled||m.id===target)).map(m=><option key={m.id} value={m.id} disabled={!m.enabled}>{memberLabel(m.id)}{!m.enabled?" · No disponible":""}</option>)}</select></label>}
     {action&&["assume","propose"].includes(action)&&schedule&&<label>Último día inclusive · {schedule.config.zone}<input type="date" value={through} min={dayInZone(schedule.config.zone)} max={lastDay} onChange={e=>setThrough(e.target.value)}/></label>}
     <p>{scope}</p>{action==="resign"&&<p className="care-alert">Dejarás de estar a cargo ahora, sin reemplazo. También termina cualquier relevo pendiente.</p>}
    </>}
    <div className="care-actions">
     {!review&&<button className="care-btn" disabled={busy} onClick={()=>void prepare()}>Revisar operación</button>}
     {review&&!pending&&!conflict&&<button className="care-btn" disabled={busy} onClick={()=>void submit(review)}>Confirmar {action==="accept"?"aceptación":"operación"}</button>}
     {pending&&<><button className="care-btn" disabled={busy} onClick={()=>void submit(pending,true)}>Consultar recibo</button><button className="care-btn care-btn-outline" disabled={busy} onClick={()=>void submit(pending)}>Reintentar misma operación</button></>}
     {review&&!pending&&<button className="care-btn care-btn-outline" disabled={busy} onClick={()=>{setReview(null);setConflict(false)}}>Volver a revisar</button>}
    </div></>}
    <Dialog.Close asChild><button className="care-btn care-btn-outline" disabled={busy||!!pending}>Cerrar</button></Dialog.Close>
   </Dialog.Content></Dialog.Portal>
  </Dialog.Root>
 </section>
}
