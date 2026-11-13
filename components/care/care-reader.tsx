"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { speechParts, type CareLocale } from "@/lib/care/assistance"
import type { SummarySection } from "@/lib/care/summary-presentation"
import { useCareAssistance, useCareLocale } from "./assistance-provider"
import { Volume2 } from "lucide-react"
import { claimCareAudio } from "./care-audio"
// Lectura local en el lenguaje del portal (L7): botones con rótulo y sin emoji; los controles finos quedan contraídos.
// ADR-042: solo voces que el navegador declara locales del idioma efectivo (español o inglés), sin voz remota de respaldo
// (AI_GUARDRAILS). También se monta del lado médico (resúmenes, entregas): usa careAssist.reader.
const btn = "cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]", note = "text-[0.9375rem] text-care-muted"
export function CareReader({ sections, label, enabled = true, locale: personalLocale }: { sections: SummarySection[]; label?: string; enabled?: boolean; locale?: CareLocale }) {
  const t = useTranslations("careAssist.reader")
  const assistance = useCareAssistance(), fallbackLocale = useCareLocale(), locale = personalLocale || fallbackLocale, allowed = enabled && (assistance?.enabled ?? true)
  const shown = label ?? t("listen"), language = locale.slice(0, 2).toLowerCase()
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]), [section, setSection] = useState(0), [part, setPart] = useState(0), [count, setCount] = useState(0)
  const [state, setState] = useState<"idle"|"reading"|"paused"|"ended"|"error">("idle"), [message, setMessage] = useState(""), [spoken, setSpoken] = useState(""), [rate, setRate] = useState(1)
  const seq = useRef(0), release = useRef<(() => void) | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null), utterance = useRef<SpeechSynthesisUtterance | null>(null)
  const fingerprint = JSON.stringify(sections)
  const voice = voices.find(v => v.lang.toLowerCase() === locale.toLowerCase()) || voices.find(v => v.lang.toLowerCase().startsWith(language))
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
    const own = new RegExp(`^${language}(?:[-_]|$)`, "i")
    const refresh = () => setVoices(window.speechSynthesis.getVoices().filter(v => v.localService && own.test(v.lang)))
    refresh(); window.speechSynthesis.addEventListener("voiceschanged", refresh)
    return () => window.speechSynthesis.removeEventListener("voiceschanged", refresh)
  }, [language])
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
        setState("ended"); setMessage(t("ended", { section: index + 1, more: sections.length > 1 ? "yes" : "no" }))
        return
      }
      setPart(n); setSpoken(parts[n])
      const u = new SpeechSynthesisUtterance(parts[n]); utterance.current = u
      u.voice = voice!; u.lang = voice!.lang; u.rate = rate
      const fail = () => { if (token === seq.current) { cancel(); setState("error"); setMessage(t("playError")) } }
      u.onerror = fail
      u.onend = () => { if (timer.current) clearTimeout(timer.current); if (token === seq.current) say(n + 1) }
      timer.current = setTimeout(fail, 60000)
      window.speechSynthesis.speak(u)
    }
    say(Math.min(from, Math.max(0, parts.length - 1)))
  }
  if (!sections.length) return null
  return <div className="min-w-0 space-y-2 rounded-2xl border border-care-line bg-care-surface p-3 [overflow-wrap:anywhere]" data-reader={shown}>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={btn} disabled={!allowed || !voice} onClick={() => play(0)}><Volume2 className="h-5 w-5" aria-hidden="true" />{shown}</button>
      {(state === "reading" || state === "paused") && <>
        <button type="button" className={btn} disabled={!allowed} onClick={() => {
          // Chrome Android ignores speechSynthesis.pause(): pausing really stops and keeps the place.
          if (state === "reading") { cancel(); setState("paused"); setMessage(t("paused")) }
          else play(section, part)
        }}>{state === "reading" ? t("pause") : t("resume")}</button>
        <button type="button" className={btn} onClick={stop}>{t("stop")}</button>
      </>}
    </div>
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-[0.9375rem] text-care-purple-ink">{t("controls")}</summary>
      <div className="space-y-3 pt-1">
        {!voice && <p className={note}>{t("noVoice")}</p>}
        {voice && <p className={note}>{t("voice", { name: voice.name, lang: voice.lang, fallback: voice.lang.toLowerCase() !== locale.toLowerCase() ? "yes" : "no" })}</p>}
        <label className="block space-y-1.5"><span className="cuidado-label">{t("section")}</span><select className="cuidado-field" aria-label={t("section")} value={Math.min(section, sections.length - 1)} onChange={e => { stop(); setSection(Number(e.target.value)); setPart(0) }}>{sections.map((s,i) => <option key={i} value={i}>{i+1}. {s.title}</option>)}</select></label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} disabled={!voice || !allowed} onClick={() => play(section)}>{t("readSection")}</button>
          <button type="button" className={btn} disabled={!voice || !allowed} onClick={() => play(section,part)}>{t("repeatPart")}</button>
          <button type="button" className={btn} disabled={!voice || !allowed || section === 0} onClick={() => play(section - 1)}>{t("previous")}</button>
          <button type="button" className={btn} disabled={!voice || !allowed || section >= sections.length-1} onClick={() => play(section + 1)}>{t("next")}</button>
        </div>
        <label className="block space-y-1.5"><span className="cuidado-label">{t("speed")}</span><select className="cuidado-field" aria-label={t("speedAria")} value={rate} onChange={e => { stop(); setRate(Number(e.target.value)) }}><option value={0.8}>{t("slow")}</option><option value={1}>{t("normal")}</option><option value={1.2}>{t("fast")}</option></select></label>
      </div>
    </details>
    {spoken && <div className="rounded-xl border-l-[3px] border-care-purple bg-care-purple-soft p-3" aria-live="off"><strong>{t("progress", { title: sections[section]?.title ?? "", part: part + 1, count, state: state === "paused" || state === "reading" ? state : "stopped" })}</strong><p className="whitespace-pre-wrap">{spoken}</p></div>}
    {message && <p className={note} aria-live="off">{message}</p>}
  </div>
}
export function CareMessageAudio({ text }: { text: string }) {
  const t = useTranslations("careAssist.reader")
  return text ? <CareReader label={t("listenMessage")} sections={[{ title: t("messageTitle"), lines: [text] }]} /> : null
}
