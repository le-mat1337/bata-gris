"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { wav } from "@/lib/voice/audio"
import { ASSIST_SECONDS, assistCopy, assistReadSchema, type AssistContext, type AssistRequest, type AssistResult } from "@/lib/care/assistance"
import { useCareAssistance } from "./assistance-provider"
import { claimCareAudio } from "./care-audio"
import { systemPromptActive, withSystemPrompt } from "./system-prompt"
import { CareReader, CareMessageAudio } from "./care-reader"
type Phase = "ready" | "permission" | "recording" | "stopped" | "processing" | "draft" | "uncertain" | "error" | "cancelled" | "expired"
export function CareDictation({ context, revisionKey, onUse }: { context: AssistContext; revisionKey: string; onUse: (result: AssistResult) => void }) {
  const assistance = useCareAssistance(), locale = assistance?.locale || "es-AR"
  const [phase, setPhase] = useState<Phase>("ready"), [seconds, setSeconds] = useState(0), [message, setMessage] = useState(""), [result, setResult] = useState<AssistResult | null>(null)
  const graph = useRef<{ audio: AudioContext; stream: MediaStream; node: AudioWorkletNode } | null>(null), samples = useRef<Int16Array[]>([]), size = useRef(0), blob = useRef<Blob | null>(null)
  const seq = useRef(0), alive = useRef(true), release = useRef<(() => void) | null>(null), ticker = useRef<ReturnType<typeof setInterval> | null>(null), controller = useRef<AbortController | null>(null), pending = useRef<AssistRequest | null>(null), stopped = useRef<(() => void) | null>(null), currentPhase = useRef<Phase>("ready")
  function change(next: Phase) { currentPhase.current = next; if (alive.current) setPhase(next) }
  function releaseGraph() {
    if (ticker.current) clearInterval(ticker.current)
    ticker.current = null
    const g = graph.current; graph.current = null
    g?.stream.getTracks().forEach(t => t.stop()); g?.node.disconnect(); void g?.audio.close().catch(() => {})
    release.current?.(); release.current = null
  }
  function cancel() {
    seq.current++; controller.current?.abort(); stopped.current?.(); stopped.current = null; releaseGraph()
    samples.current = []; size.current = 0; blob.current = null
    if (pending.current && assistance?.enabled) void assistance.request("", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operationId: pending.current.operationId }) }).catch(() => {})
    pending.current = null
    if (alive.current) { setResult(null); change("cancelled") }
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false; cancel() } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    cancel()
  }, [revisionKey, assistance?.enabled]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Only an actual capture is discarded and announced; an idle dictation has nothing to lose (OBS-C09).
    const hidden = () => { if (document.hidden && !systemPromptActive()) { const capturing = ["permission", "recording", "stopped"].includes(currentPhase.current); cancel(); if (capturing) setMessage("La captura se descartó al salir de la pestaña. No se reanuda sola.") } }
    document.addEventListener("visibilitychange", hidden)
    return () => document.removeEventListener("visibilitychange", hidden)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  async function stop() {
    const g = graph.current
    if (!g || currentPhase.current !== "recording") return
    change("stopped")
    await new Promise<void>(resolve => { const timer = setTimeout(resolve,1000); stopped.current = () => { clearTimeout(timer); resolve() }; g.node.port.postMessage("stop") })
    stopped.current = null; releaseGraph()
    if (!alive.current || (currentPhase.current as Phase) !== "stopped") return
    const pcm = new Int16Array(size.current)
    let offset = 0
    for (const part of samples.current) { pcm.set(part,offset); offset += part.length }
    samples.current = []; blob.current = new Blob([wav(pcm)], { type: "audio/wav" })
    setMessage("Captura detenida. El audio todavía no se envió. Enviar a transcribir es una acción aparte.")
  }
  async function start() {
    if (!assistance?.enabled || !assistance.remote) { setMessage(assistCopy("unavailable",locale)); return }
    cancel(); const token = ++seq.current
    release.current = claimCareAudio(cancel)
    change("permission"); setMessage(""); setSeconds(0)
    let stream: MediaStream | undefined, audio: AudioContext | undefined
    try {
      const access = await assistance.request()
      if (!access.ok) throw Error()
      if (!alive.current || seq.current !== token) return
      if (!navigator.mediaDevices?.getUserMedia || !("AudioWorkletNode" in window)) throw Error()
      stream = await withSystemPrompt(() => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false }))
      if (!alive.current || seq.current !== token) { stream.getTracks().forEach(t => t.stop()); return }
      audio = new AudioContext({ sampleRate: 16000 })
      await audio.audioWorklet.addModule("/voice-capture.js")
      if (!alive.current || seq.current !== token) { stream.getTracks().forEach(t => t.stop()); await audio.close(); return }
      const node = new AudioWorkletNode(audio,"voice-capture")
      graph.current = { audio, stream, node }
      node.port.onmessage = ({ data }) => {
        if (token !== seq.current) return
        if (data.samples) {
          const chunk = (data.samples as Int16Array).slice(0, Math.max(0, 16000*ASSIST_SECONDS-size.current))
          samples.current.push(chunk); size.current += chunk.length
          if (size.current >= 16000*ASSIST_SECONDS) void stop()
        }
        if (data.stopped) stopped.current?.()
      }
      audio.createMediaStreamSource(stream).connect(node)
      const muted = audio.createGain(); muted.gain.value = 0; node.connect(muted); muted.connect(audio.destination)
      stream.getTracks().forEach(t => t.addEventListener("ended", () => { if (graph.current) { void stop(); setMessage("El micrófono se interrumpió. Revisá el audio capturado antes de enviarlo.") } }, { once: true }))
      await audio.resume(); change("recording")
      let elapsed = 0
      ticker.current = setInterval(() => { elapsed++; setSeconds(elapsed); if (elapsed >= ASSIST_SECONDS) void stop() },1000)
    } catch {
      stream?.getTracks().forEach(t => t.stop()); if (audio && audio.state !== "closed") void audio.close(); releaseGraph()
      if (alive.current && seq.current === token) { change("error"); setMessage("No pudimos abrir el micrófono. Comprobá el permiso y el dispositivo; la carga manual sigue disponible.") }
    }
  }
  async function send(reconcile = false) {
    if (!assistance || !blob.current || currentPhase.current === "processing") return
    const token = seq.current
    pending.current ||= { operationId: crypto.randomUUID(), context, kind: "transcribe", locale, text: null, parentId: null, consent: true }
    controller.current = new AbortController(); change("processing"); setMessage("")
    try {
      let response: Response
      if (reconcile) response = await assistance.request(`?operation=${pending.current.operationId}`, { signal: controller.current.signal })
      else {
        const form = new FormData(); form.set("request", JSON.stringify(pending.current)); form.set("file", blob.current, "dictado.wav")
        response = await assistance.request("", { method: "POST", body: form, signal: controller.current.signal })
      }
      const data = await response.json()
      if (token !== seq.current || !alive.current) return
      if (!response.ok) { change("error"); setMessage(data.error || "No pudimos transcribir."); return }
      const read = assistReadSchema.parse(data)
      if (read.state === "ready" && read.result) { blob.current = null; setResult(read.result); change("draft"); setMessage("Transcripción disponible. Todavía no se aplicó ni se guardó.") }
      else if (read.state === "processing") { change("uncertain"); setMessage("El pedido sigue en proceso. Comprobalo sin volver a enviarlo.") }
      else { change(read.state === "expired" ? "expired" : "error"); setMessage("No hay una transcripción disponible. Podés descartar e iniciar otro dictado; el pedido anterior pudo haberse procesado.") }
    } catch {
      if (token === seq.current && alive.current) { change("uncertain"); setMessage("No pudimos comprobar la transcripción. Comprobá el mismo pedido; no se volvió a consumir el proveedor.") }
    }
  }
  return <div className="care-dictation">
    <p className="care-note">{assistCopy("correction",locale)} Máximo 60 segundos.</p>
    <CareReader label="Escuchar cómo dictar" sections={[{ title: "Dictado", lines: [assistCopy("correction",locale), assistCopy("consent",locale), "Primero grabar, después detener y enviar. La transcripción debe revisarse antes de aplicarla."] }]} />
    <div className="care-audio-actions">
      {!["recording","permission","processing","draft","uncertain","stopped"].includes(phase) && <button type="button" className="care-btn care-btn-secondary" disabled={!assistance?.enabled || !assistance.remote} onClick={() => void start()}>🎙 {assistCopy("start",locale)}</button>}
      {phase === "recording" && <button type="button" className="care-btn" onClick={() => void stop()}>Detener dictado · {seconds} s</button>}
      {phase === "stopped" && <button type="button" className="care-btn" onClick={() => void send()}>{assistCopy("send",locale)}</button>}
      {phase === "uncertain" && <button type="button" className="care-btn" onClick={() => void send(true)}>Comprobar transcripción</button>}
      {phase === "uncertain" && <button type="button" className="care-small-button" onClick={() => void send()}>Reintentar el mismo envío</button>}
      {!["ready","cancelled"].includes(phase) && <button type="button" className="care-small-button" onClick={cancel}>Descartar dictado</button>}
    </div>
    {!assistance?.remote && <p className="care-note">{assistCopy("unavailable",locale)}</p>}
    {phase === "permission" && <p role="status">Solicitando permiso de micrófono…</p>}
    {phase === "processing" && <p role="status">Procesando audio. Todavía no está guardado.</p>}
    {phase === "stopped" && <p className="care-note">{assistCopy("consent",locale)} El audio se descarta después del procesamiento; no queda como respaldo.</p>}
    {message && <><p aria-live="polite">{message}</p><CareMessageAudio text={message}/></>}
    {result && phase === "draft" && <div className="care-assist-review"><h4>Transcripción para revisar</h4><p className="care-literal">{result.text}</p>{result.warnings.map((w, i) => <p className="care-alert" role="note" key={i}>{w}</p>)}<CareReader label="Escuchar transcripción" sections={[{ title: "Transcripción", lines: [result.text, ...result.warnings] }]}/><button type="button" className="care-btn" onClick={() => { pending.current = null; onUse(result) }}>Usar esta transcripción</button></div>}
  </div>
}
