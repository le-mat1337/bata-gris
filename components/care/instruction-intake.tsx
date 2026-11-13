"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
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
  const t = useTranslations("careInstructions"), ta = useTranslations("careAssist"), tw = useTranslations("careWellbeing")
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
      if (!response.ok) { setMessage(data.error || t("intake.processFailed")); setPhase("error"); return }
      const read = assistReadSchema.parse(data)
      if (read.state === "ready" && read.result) {
        setResult(read.result); setItems(read.result.items.map((i,index) => ({ id:read.result!.targets[index],content:i.content,sources:[index],excluded:false,saved:false }))); setPhase("draft")
        setMessage(t("intake.draftReady"))
      } else if (read.state === "processing") {setPhase("uncertain");setMessage(t("intake.stillProcessing"))}
      else {setPhase("error");setMessage(t("intake.noResult"))}
    } catch { if (alive.current && generation === seq.current) {setPhase("uncertain");setMessage(t("intake.uncertain"))} }
  }
  // Camera photos usually exceed 3 MB: prepare (scale, orient, re-encode) on the device first.
  const photoRun = useRef(0)
  async function choosePhoto(selected: File | null) {
    invalidate(); setFile(null); setBackup(false)
    const run = ++photoRun.current
    if (!selected) return
    setMessage(t("photo.preparing"))
    try {
      const prepared = await preparePhoto(selected)
      if (!alive.current || run !== photoRun.current) return
      setMessage(""); setFile(prepared)
    } catch (e) {
      if (!alive.current || run !== photoRun.current) return
      setMessage(e instanceof PhotoPrepareError ? t("intake.photoProblem", { problem: t(`photo.${e.code}`) }) : t("photo.prepareFailed"))
    }
  }
  const current = items.find(i => i.id === editing)
  return <section className="care-card care-instruction-form care-assist-intake" aria-label={t("intake.title")}>
    <h3>{t("intake.title")}</h3><p>{t.rich("intake.for", { name: patient.name, place: lugarDe(patient, tw), b: (chunks) => <strong>{chunks}</strong> })}</p>
    <p className="care-note">{assistCopy("consent",locale,ta)} {t("intake.notMedical")}</p>
    <CareReader label={t("intake.listenHow")} sections={[{title:t("intake.readerTitle"),lines:[t("intake.readerPatient",{name:patient.name,place:lugarDe(patient, tw)}),assistCopy("consent",locale,ta),t("intake.readerSteps")]}]}/>
    {!result && <>
      <label>{t("intake.choosePhoto")}<input type="file" accept="image/jpeg,image/png" onChange={e => void choosePhoto(e.target.files?.[0] || null)}/></label>
      <label>{t("intake.takePhoto")}<input type="file" accept="image/jpeg,image/png" capture="environment" onChange={e => void choosePhoto(e.target.files?.[0] || null)}/></label>
      {/* A private object URL must never pass through an image optimization service. */}
      {/* eslint-disable @next/next/no-img-element */}
      {file && <><figure><img className="care-photo-preview" src={url || undefined} alt={t("intake.photoAlt")}/><figcaption>{t("intake.photoCaption")}</figcaption></figure><button type="button" className="care-small-button" onClick={() => {invalidate();setFile(null)}}>{t("intake.discardPhoto")}</button><button type="button" className="care-btn" disabled={!enabled || !assist?.remote || phase === "processing" || phase === "uncertain"} onClick={() => void process("image")}>{t("intake.extractPhoto")}</button></>}
      <label>{t("intake.textLabel")}<textarea maxLength={8000} value={text} onChange={e => {invalidate();setText(e.target.value)}} rows={4}/></label>
      <CareDictation context={{form:"instruction",draftId,revision:0,field:"intake"}} revisionKey={text} onUse={r => {invalidate();setText(r.text);setParent(r.operationId)}}/>
      {text && <CareReader label={t("intake.listenText")} sections={[{title:t("intake.textTitle"),lines:[text]}]}/>}
      <button type="button" className="care-btn" disabled={!text.trim() || !enabled || !assist?.remote || phase === "processing" || phase === "uncertain"} onClick={() => void process("structure")}>{t("intake.proposeFromText")}</button>
    </>}
    {phase === "processing" && <p role="status">{t("intake.processing")}</p>}
    {phase === "uncertain" && <button type="button" className="care-btn" onClick={() => void process(pending.current?.request.kind === "image" ? "image" : "structure",true)}>{t("intake.checkExtraction")}</button>}
    {phase === "uncertain" && <button type="button" className="care-small-button" onClick={() => void process(pending.current?.request.kind === "image" ? "image" : "structure")}>{t("intake.retrySame")}</button>}
    {phase === "error" && <button type="button" className="care-small-button" onClick={invalidate}>{t("intake.discardRequest")}</button>}
    {message && <><p role="status" className="care-alert">{message}</p><CareMessageAudio text={message}/></>}
    {result && <>
      <details open><summary>{t("intake.extractedSummary")}</summary><p className="care-literal">{result.text || t("intake.noUsefulText")}</p>{result.warnings.map((w,i) => <p className="care-alert" key={i}>{w}</p>)}<CareReader label={t("intake.listenExtraction")} sections={[{title:t("intake.extractedTitle"),lines:[result.text,...result.warnings]}]}/></details>
      <p>{t("intake.eachConfirmation")}</p>
      {file && <label className="care-review-check"><input type="checkbox" checked={backup} onChange={e => setBackup(e.target.checked)} disabled={!!editing}/>{t("intake.keepBackup")}</label>}
      {!editing && <ol className="care-intake-items">{items.map((i,index) => <li key={i.id}><h4>{t("intake.itemHeading", { n: index+1, status: i.saved ? "saved" : i.excluded ? "excluded" : "pending" })}</h4><p className="care-literal">{i.content.receivedText || i.content.medication?.name || t("intake.completeSplit")}</p>{i.sources.flatMap(n => result.items[n]?.warnings || []).map((w,k) => <p className="care-note" key={k}>{w}</p>)}<CareReader label={t("intake.listenItem", { n: index+1 })} sections={[{title:t("intake.item", { n: index+1 }),lines:[i.content.receivedText || i.content.medication?.name || t("intake.noText")]}]}/>{!i.saved && <div className="care-audio-actions"><button type="button" className="care-btn" disabled={i.excluded} onClick={() => setEditing(i.id)}>{t("intake.reviewItem", { n: index+1 })}</button><button type="button" className="care-small-button" onClick={() => setItems(v => v.map(x => x.id===i.id ? {...x,excluded:!x.excluded}:x))}>{i.excluded ? t("intake.include") : t("intake.exclude")}</button>{items[index+1] && !items[index+1].saved && <button type="button" className="care-small-button" onClick={() => {
        const next=items[index+1]
        setItems(v => v.filter(x => x.id!==next.id).map(x => x.id===i.id ? {...x,content:{...emptyContent("general"),receivedText:[i.content.receivedText || i.content.medication?.name,next.content.receivedText || next.content.medication?.name].filter(Boolean).join("\n")},sources:[...i.sources,...next.sources],excluded:false}:x))
      }}>{t("intake.merge")}</button>}</div>}</li>)}</ol>}
      {!editing && items.length < result.targets.length && <button type="button" className="care-small-button" onClick={() => {
        const id=result.targets.find(id => !items.some(i => i.id===id))!
        setItems(v => [...v,{id,content:emptyContent("general"),sources:[0],saved:false,excluded:false}])
      }}>{t("intake.addItem")}</button>}
      {current && <InstructionEditor key={current.id} target={{kind:current.content.kind,action:"create",id:current.id,initial:current.content,evidence:current.sources.filter(n => result.items[n]).map(item => ({operationId:result.operationId,item})),backup:file && backup ? file : undefined}} patient={patient} enabled={enabled} onDenied={onDenied} onCancel={() => setEditing(null)} onSaved={() => {setItems(v => v.map(i => i.id===current.id ? {...i,saved:true}:i));setEditing(null);setMessage(t("intake.itemSaved"));onSaved()}}/>}
    </>}
    <button type="button" className="care-small-button" onClick={() => {invalidate();onClose()}}>{t("intake.close")}</button>
  </section>
}
