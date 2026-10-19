"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { speechParts, type CareLocale } from "@/lib/care/assistance"
import type { SummarySection } from "@/lib/care/summary-presentation"
import { useCareAssistance } from "./assistance-provider"
import { claimCareAudio } from "./care-audio"
export function CareReader({ sections, label = "Escuchar", enabled = true, locale: personalLocale }: { sections: SummarySection[]; label?: string; enabled?: boolean; locale?: CareLocale }) {
  const assistance = useCareAssistance(), locale = personalLocale || assistance?.locale || "es-AR", allowed = enabled && (assistance?.enabled ?? true)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]), [section, setSection] = useState(0), [part, setPart] = useState(0), [count, setCount] = useState(0)
  const [state, setState] = useState<"idle"|"reading"|"paused"|"ended"|"error">("idle"), [message, setMessage] = useState(""), [spoken, setSpoken] = useState(""), [rate, setRate] = useState(1)
  const seq = useRef(0), release = useRef<(() => void) | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), utterance = useRef<SpeechSynthesisUtterance | null>(null)
  const fingerprint = JSON.stringify(sections)
  const voice = voices.find(v => v.lang.toLowerCase() === locale.toLowerCase()) || voices.find(v => v.lang.toLowerCase().startsWith("es"))
  function cancel() {
    seq.current++
    if (timer.current) clearTimeout(timer.current)
    if (utterance.current && "speechSynthesis" in window) window.speechSynthesis.cancel()
    utterance.current = null
    release.current?.(); release.current = null
  }
  function stop() { cancel(); setState("idle"); setSpoken("") }
  useEffect(() => {
    if (!("speechSynthesis" in window)) return
    const refresh = () => setVoices(window.speechSynthesis.getVoices().filter(v => v.localService && /^es(?:[-_]|$)/i.test(v.lang)))
    refresh(); window.speechSynthesis.addEventListener("voiceschanged", refresh)
    return () => window.speechSynthesis.removeEventListener("voiceschanged", refresh)
  }, [])
  useLayoutEffect(() => {
    cancel()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- A changed authorized document must never show the old playback as active.
    setState("idle"); setSpoken("")
    // Context/content changes invalidate queued audio, including hidden permission states.
    return cancel
  }, [allowed, fingerprint, locale])
  useEffect(() => {
    const hidden = () => { if (document.hidden) stop() }
    document.addEventListener("visibilitychange", hidden)
    return () => document.removeEventListener("visibilitychange", hidden)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  function play(index = section, from = 0) {
    if (!allowed || document.hidden || !voice || !sections[index]) return
    cancel()
    release.current = claimCareAudio(stop)
    const token = ++seq.current, parts = speechParts(sections[index].title + ". " + sections[index].lines.join("\n"))
    setSection(index); setCount(parts.length); setState("reading"); setMessage("")
    function say(n: number) {
      if (token !== seq.current) return
      if (n >= parts.length) {
        utterance.current = null; release.current?.(); release.current = null
        setState("ended"); setMessage(`Sección ${index + 1} terminada. ${sections.length > 1 ? "Podés elegir otra sección; esto no indica que hayas escuchado todo el documento." : ""}`)
        return
      }
      setPart(n); setSpoken(parts[n])
      const u = new SpeechSynthesisUtterance(parts[n]); utterance.current = u
      u.voice = voice!; u.lang = voice!.lang; u.rate = rate
      const fail = () => { if (token === seq.current) { cancel(); setState("error"); setMessage("No pudimos reproducir esta parte. Podés repetirla o consultar el texto.") } }
      u.onerror = fail
      u.onend = () => { if (timer.current) clearTimeout(timer.current); if (token === seq.current) say(n + 1) }
      timer.current = setTimeout(fail, 60000)
      window.speechSynthesis.speak(u)
    }
    say(Math.min(from, Math.max(0, parts.length - 1)))
  }
  if (!sections.length) return null
  return <div className="care-reader" data-reader={label}>
    <div className="care-audio-actions">
      <button type="button" className="care-small-button" disabled={!allowed || !voice} onClick={() => play(0)}><span aria-hidden="true">🔊</span> {label}</button>
      {(state === "reading" || state === "paused") && <>
        <button type="button" className="care-small-button" disabled={!allowed} onClick={() => {
          if (state === "reading") { window.speechSynthesis.pause(); if (timer.current) clearTimeout(timer.current); setState("paused") }
          else { window.speechSynthesis.resume(); setState("reading"); timer.current = setTimeout(() => { stop(); setMessage("La lectura se detuvo. Podés repetir esta parte.") }, 60000) }
        }}>{state === "reading" ? "Pausar lectura" : "Continuar lectura"}</button>
        <button type="button" className="care-small-button" onClick={stop}>Detener lectura</button>
      </>}
    </div>
    <details>
      <summary>Secciones y controles de escucha</summary>
      {!voice && <p className="care-note">No hay una voz española local disponible en este navegador. El texto sigue disponible; comprobá las voces del dispositivo.</p>}
      {voice && <p className="care-note">Voz: {voice.name} · {voice.lang}{voice.lang.toLowerCase() !== locale.toLowerCase() ? " · alternativa en español" : ""}</p>}
      <label>Sección para escuchar<select aria-label="Sección para escuchar" value={Math.min(section, sections.length - 1)} onChange={e => { stop(); setSection(Number(e.target.value)); setPart(0) }}>{sections.map((s,i) => <option key={i} value={i}>{i+1}. {s.title}</option>)}</select></label>
      <div className="care-audio-actions">
        <button type="button" className="care-small-button" disabled={!voice || !allowed} onClick={() => play(section)}>Leer esta sección</button>
        <button type="button" className="care-small-button" disabled={!voice || !allowed} onClick={() => play(section,part)}>Repetir parte</button>
        <button type="button" className="care-small-button" disabled={!voice || !allowed || section === 0} onClick={() => play(section - 1)}>Sección anterior</button>
        <button type="button" className="care-small-button" disabled={!voice || !allowed || section >= sections.length-1} onClick={() => play(section + 1)}>Sección siguiente</button>
      </div>
      <label>Velocidad<select aria-label="Velocidad de lectura" value={rate} onChange={e => { stop(); setRate(Number(e.target.value)) }}><option value={0.8}>Lenta</option><option value={1}>Normal</option><option value={1.2}>Rápida</option></select></label>
    </details>
    {spoken && <div className="care-spoken" aria-live="off"><strong>{sections[section]?.title} · Parte {part+1} de {count} · {state === "paused" ? "En pausa" : state === "reading" ? "Leyendo" : "Lectura detenida"}</strong><p>{spoken}</p></div>}
    {message && <p className="care-note" aria-live="off">{message}</p>}
  </div>
}
export function CareMessageAudio({ text }: { text: string }) {
  return text ? <CareReader label="Escuchar mensaje" sections={[{ title: "Resultado de la acción", lines: [text] }]} /> : null
}
