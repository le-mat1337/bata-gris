"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { emptyContent, type InstructionContent } from "@/lib/care/instructions"
import { preparePhoto, PhotoPrepareError } from "@/lib/care/image-prepare"
import { assistCopy, assistReadSchema, type AssistRequest, type AssistResult } from "@/lib/care/assistance"
import { useCareAssistance } from "./assistance-provider"
import { CareDictation } from "./care-dictation"
import { CareReader, CareMessageAudio } from "./care-reader"
import { InstructionEditor } from "./instruction-editor"
import { lugarDe } from "@/lib/care/personal"
type Item = { id: string; content: InstructionContent; sources: number[]; excluded: boolean; saved: boolean }
export function CareInstructionIntake({ patient, enabled, onDenied, onSaved, onClose }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; onSaved: () => void; onClose: () => void }) {
  const assist = useCareAssistance(), locale = assist?.locale || "es-AR"
  const [draftId] = useState(() => crypto.randomUUID()), [text,setText] = useState(""), [file,setFile] = useState<File | null>(null), [url,setUrl] = useState("")
  const [result,setResult] = useState<AssistResult | null>(null), [parent,setParent] = useState<string | null>(null), [items,setItems] = useState<Item[]>([]), [editing,setEditing] = useState<string | null>(null), [backup,setBackup] = useState(false)
  const [phase,setPhase] = useState<"ready"|"processing"|"uncertain"|"draft"|"error">("ready"), [message,setMessage] = useState("")
  const seq = useRef(0), pending = useRef<{ request: AssistRequest; file: File | null } | null>(null), controller = useRef<AbortController | null>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false; controller.current?.abort() } }, [])
  useLayoutEffect(() => { if (!enabled) { seq.current++; controller.current?.abort() } }, [enabled])
  useEffect(() => {
    if (!file) return
    const next = URL.createObjectURL(file)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- File previews are ephemeral and revoked at replacement/unmount.
    setUrl(next)
    return () => { URL.revokeObjectURL(next); setUrl("") }
  }, [file])
  function invalidate() {
    seq.current++; controller.current?.abort()
    if (pending.current && assist) void assist.request("", { method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ operationId:pending.current.request.operationId }) }).catch(() => {})
    pending.current = null; setResult(null); setItems([]); setEditing(null); setPhase("ready")
  }
  async function process(kind: "image"|"structure", check = false) {
    if (!assist || !enabled || phase === "processing") return
    const generation = ++seq.current
    pending.current ||= { request: { operationId:crypto.randomUUID(), context:{ form:"instruction",draftId,revision:generation,field:"intake" },kind,locale,text:kind === "structure" ? text : null,parentId:kind === "structure" ? parent : null,consent:true },file:kind === "image" ? file : null }
    controller.current = new AbortController(); setPhase("processing"); setMessage("")
    try {
      let response: Response
      if (check) response = await assist.request(`?operation=${pending.current.request.operationId}`, {signal:controller.current.signal})
      else if (pending.current.file) {
        const body = new FormData(); body.set("request",JSON.stringify(pending.current.request)); body.set("file",pending.current.file)
        response = await assist.request("", {method:"POST",body,signal:controller.current.signal})
      } else response = await assist.request("", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(pending.current.request),signal:controller.current.signal})
      const data = await response.json()
      if (!alive.current || generation !== seq.current) return
      if (!response.ok) { setMessage(data.error || "No pudimos procesar."); setPhase("error"); return }
      const read = assistReadSchema.parse(data)
      if (read.state === "ready" && read.result) {
        setResult(read.result); setItems(read.result.items.map((i,index) => ({ id:read.result!.targets[index],content:i.content,sources:[index],excluded:false,saved:false }))); setPhase("draft")
        setMessage("Borrador privado disponible. Cada elemento se revisa y confirma por separado.")
      } else if (read.state === "processing") {setPhase("uncertain");setMessage("Sigue en proceso. Comprobá el mismo pedido.")}
      else {setPhase("error");setMessage("No hay un resultado disponible. Cada extracción admite hasta 12 indicaciones: si el texto o la foto tiene más, dividilo en partes. Podés descartar e intentar una nueva extracción. El pedido anterior pudo haberse procesado.")}
    } catch { if (alive.current && generation === seq.current) {setPhase("uncertain");setMessage("Resultado incierto. Comprobá este pedido antes de volver a solicitar extracción.")} }
  }
  // Camera photos usually exceed 3 MB: prepare (scale, orient, re-encode) on the device first.
  const photoRun = useRef(0)
  async function choosePhoto(selected: File | null) {
    invalidate(); setFile(null); setBackup(false)
    const run = ++photoRun.current
    if (!selected) return
    setMessage("Preparando la foto en este dispositivo…")
    try {
      const prepared = await preparePhoto(selected)
      if (!alive.current || run !== photoRun.current) return
      setMessage(""); setFile(prepared)
    } catch (e) {
      if (!alive.current || run !== photoRun.current) return
      setMessage(e instanceof PhotoPrepareError ? e.message + " PDF sigue disponible como respaldo manual, sin extracción." : "No pudimos preparar la foto. Probá con otra.")
    }
  }
  const current = items.find(i => i.id === editing)
  return <section className="care-card care-instruction-form care-assist-intake" aria-label="Incorporar por foto, voz o texto">
    <h3>Incorporar por foto, voz o texto</h3><p>Para <strong>{patient.name}</strong> · {lugarDe(patient)}</p>
    <p className="care-note">{assistCopy("consent",locale)} La revisión familiar no es validación médica.</p>
    <CareReader label="Escuchar cómo incorporar" sections={[{title:"Incorporar indicaciones",lines:[`Paciente: ${patient.name}. Hospital: ${lugarDe(patient)}.`,assistCopy("consent",locale),"Elegí una foto o dictá el texto recibido. La extracción propone elementos. Cada uno se revisa y confirma por separado. No se activa seguimiento."]}]}/>
    {!result && <>
      <label>Elegir una foto (JPEG/PNG)<input type="file" accept="image/jpeg,image/png" onChange={e => void choosePhoto(e.target.files?.[0] || null)}/></label>
      <label>Tomar una foto con la cámara<input type="file" accept="image/jpeg,image/png" capture="environment" onChange={e => void choosePhoto(e.target.files?.[0] || null)}/></label>
      {/* A private object URL must never pass through an image optimization service. */}
      {/* eslint-disable @next/next/no-img-element */}
      {file && <><figure><img className="care-photo-preview" src={url || undefined} alt="Foto seleccionada para revisar antes de extraer"/><figcaption>Comprobá orientación y legibilidad. El original se conserva solo si lo elegís como respaldo de un elemento.</figcaption></figure><button type="button" className="care-small-button" onClick={() => {invalidate();setFile(null)}}>Descartar foto</button><button type="button" className="care-btn" disabled={!enabled || !assist?.remote || phase === "processing" || phase === "uncertain"} onClick={() => void process("image")}>Extraer indicaciones de la foto</button></>}
      <label>Texto recibido para interpretar<textarea maxLength={8000} value={text} onChange={e => {invalidate();setText(e.target.value)}} rows={4}/></label>
      <CareDictation context={{form:"instruction",draftId,revision:0,field:"intake"}} revisionKey={text} onUse={r => {invalidate();setText(r.text);setParent(r.operationId)}}/>
      {text && <CareReader label="Escuchar texto antes de interpretar" sections={[{title:"Texto de entrada",lines:[text]}]}/>}
      <button type="button" className="care-btn" disabled={!text.trim() || !enabled || !assist?.remote || phase === "processing" || phase === "uncertain"} onClick={() => void process("structure")}>Proponer elementos desde el texto</button>
    </>}
    {phase === "processing" && <p role="status">Procesando. Todavía no hay una indicación guardada.</p>}
    {phase === "uncertain" && <button type="button" className="care-btn" onClick={() => void process(pending.current?.request.kind === "image" ? "image" : "structure",true)}>Comprobar extracción</button>}
    {phase === "uncertain" && <button type="button" className="care-small-button" onClick={() => void process(pending.current?.request.kind === "image" ? "image" : "structure")}>Reintentar el mismo envío</button>}
    {phase === "error" && <button type="button" className="care-small-button" onClick={invalidate}>Descartar pedido y preparar otro</button>}
    {message && <><p role="status" className="care-alert">{message}</p><CareMessageAudio text={message}/></>}
    {result && <>
      <details open><summary>Texto extraído completo y límites</summary><p className="care-literal">{result.text || "Sin texto útil"}</p>{result.warnings.map((w,i) => <p className="care-alert" key={i}>{w}</p>)}<CareReader label="Escuchar extracción completa" sections={[{title:"Texto extraído",lines:[result.text,...result.warnings]}]}/></details>
      <p>Cada confirmación guarda solo ese elemento. Los demás siguen privados en esta pestaña. Se descartan al salir; no se guardan automáticamente.</p>
      {file && <label className="care-review-check"><input type="checkbox" checked={backup} onChange={e => setBackup(e.target.checked)} disabled={!!editing}/>Conservar la foto original como respaldo del próximo elemento que revise. Será visible a integrantes del círculo.</label>}
      {!editing && <ol className="care-intake-items">{items.map((i,index) => <li key={i.id}><h4>Elemento {index+1} · {i.saved ? "Guardado comprobado" : i.excluded ? "Excluido" : "Pendiente de revisión"}</h4><p className="care-literal">{i.content.receivedText || i.content.medication?.name || "Completar separación"}</p>{i.sources.flatMap(n => result.items[n]?.warnings || []).map((w,k) => <p className="care-note" key={k}>{w}</p>)}<CareReader label={`Escuchar elemento ${index+1}`} sections={[{title:`Elemento ${index+1}`,lines:[i.content.receivedText || i.content.medication?.name || "Sin texto"]}]}/>{!i.saved && <div className="care-audio-actions"><button type="button" className="care-btn" disabled={i.excluded} onClick={() => setEditing(i.id)}>Revisar elemento {index+1}</button><button type="button" className="care-small-button" onClick={() => setItems(v => v.map(x => x.id===i.id ? {...x,excluded:!x.excluded}:x))}>{i.excluded ? "Incluir elemento" : "Excluir elemento"}</button>{items[index+1] && !items[index+1].saved && <button type="button" className="care-small-button" onClick={() => {
        const next=items[index+1]
        setItems(v => v.filter(x => x.id!==next.id).map(x => x.id===i.id ? {...x,content:{...emptyContent("general"),receivedText:[i.content.receivedText || i.content.medication?.name,next.content.receivedText || next.content.medication?.name].filter(Boolean).join("\n")},sources:[...i.sources,...next.sources],excluded:false}:x))
      }}>Combinar con el siguiente</button>}</div>}</li>)}</ol>}
      {!editing && items.length < result.targets.length && <button type="button" className="care-small-button" onClick={() => {
        const id=result.targets.find(id => !items.some(i => i.id===id))!
        setItems(v => [...v,{id,content:emptyContent("general"),sources:[0],saved:false,excluded:false}])
      }}>Agregar elemento para corregir separación</button>}
      {current && <InstructionEditor key={current.id} target={{kind:current.content.kind,action:"create",id:current.id,initial:current.content,evidence:current.sources.filter(n => result.items[n]).map(item => ({operationId:result.operationId,item})),backup:file && backup ? file : undefined}} patient={patient} enabled={enabled} onDenied={onDenied} onCancel={() => setEditing(null)} onSaved={() => {setItems(v => v.map(i => i.id===current.id ? {...i,saved:true}:i));setEditing(null);setMessage("Elemento guardado y comprobado. Revisá los pendientes antes de terminar.");onSaved()}}/>}
    </>}
    <button type="button" className="care-small-button" onClick={() => {invalidate();onClose()}}>Cerrar carga · descartar pendientes</button>
  </section>
}
