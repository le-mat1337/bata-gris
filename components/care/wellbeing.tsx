/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation discards private drafts. */
"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { wellbeingContextSchema, type WellbeingContext } from "@/lib/care/wellbeing"
import { stopCareAudio } from "./care-audio"
import { WellbeingPanel } from "./wellbeing-panel"
import { careSessionSchema } from "@/lib/care/contracts"
import { Bienestar } from "./proto/bienestar"
import { Bnav, FloatingPills, Screen, Topbar } from "./proto/shell"
import { famTheme } from "./proto/css"
import { carePeople } from "./proto/people"
import { usePersonalProfile } from "./proto/profile"

export function CareWellbeing() {
  const [context, setContext] = useState<WellbeingContext | null>(null), [enabled, setEnabled] = useState(false), [message, setMessage] = useState("")
  const [retry, setRetry] = useState(0), leaving = useRef(false), host = useRef<HTMLDivElement>(null)
  const [people, setPeople] = useState<ReturnType<typeof carePeople>>({ yo: null, familiares: [] })
  const profile = usePersonalProfile(enabled)
  // Solo nombres y vínculos para los círculos de la barra; nada del espacio privado.
  useEffect(() => {
    if (!enabled) return
    fetch("/api/care/session", { cache: "no-store" }).then(r => r.json()).then(d => setPeople(carePeople(careSessionSchema.parse(d).patients))).catch(() => {})
  }, [enabled])
  const reloadContext = useCallback(async () => {
    try { setContext(wellbeingContextSchema.parse(await (await fetch("/api/care/wellbeing?view=context", { cache: "no-store" })).json())) } catch { setRetry(n => n + 1) }
  }, [])
  const denied = useCallback(() => { document.documentElement.dataset.wellbeingAccess = "blocked"; if (host.current) { host.current.hidden = true; host.current.inert = true }; stopCareAudio(); setEnabled(false); setRetry(n => n + 1) }, [])
  useEffect(() => {
    let epoch = 0, controller: AbortController | null = null, account: string | null = null, pageActive = true
    const hide = () => {
      epoch++; controller?.abort(); stopCareAudio()
      document.documentElement.dataset.wellbeingAccess = "blocked"
      // Synchronous concealment also protects a page captured in the back-forward cache.
      if (host.current) { host.current.hidden = true; host.current.inert = true }
      setEnabled(false)
    }
    async function verify(background = false) {
      if (leaving.current || document.hidden || !pageActive) return
      if (!background) hide()
      const generation = ++epoch
      controller?.abort(); controller = new AbortController()
      const active = controller, timer = setTimeout(() => active.abort(), 8000)
      try {
        const response = await fetch("/api/care/wellbeing?view=context", { cache: "no-store", signal: active.signal })
        const raw = await response.json()
        if (generation !== epoch || leaving.current) return
        if (!response.ok) {
          if ([401, 403, 404].includes(response.status)) { setContext(null); account = null }
          throw Error(response.status === 401 ? "La sesión venció. Volvé a ingresar." : response.status === 404 ? "Tu espacio no está habilitado para esta cuenta." : "No pudimos verificar tu acceso personal. Reintentá con conexión.")
        }
        const data = wellbeingContextSchema.parse(raw)
        if (account && account !== data.profile.userId) { stopCareAudio(); setContext(null) }
        account = data.profile.userId
        document.documentElement.dataset.wellbeingAccess = "verified"
        setContext(data); setEnabled(true); setMessage("")
        if (host.current) { host.current.hidden = false; host.current.inert = false }
      } catch (e) {
        if (generation === epoch && !leaving.current) {
          const explanation = e instanceof Error && !active.signal.aborted ? e.message : "No pudimos verificar tu acceso personal. Reintentá con conexión."
          hide(); setMessage(explanation)
        }
      } finally { clearTimeout(timer) }
    }
    const foreground = () => void verify(), visibility = () => document.hidden ? hide() : foreground()
    const pageHide = () => { pageActive = false; hide() }, pageShow = () => { pageActive = true; foreground() }
    const offline = () => { hide(); setMessage("No pudimos verificar tu acceso personal. Reintentá con conexión.") }
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || account && account !== session?.user.id) { hide(); setContext(null); account = null; foreground() }
    })
    void verify()
    const interval = setInterval(() => void verify(true), 15000)
    window.addEventListener("focus", foreground); window.addEventListener("online", foreground); window.addEventListener("offline", offline)
    window.addEventListener("pageshow", pageShow); window.addEventListener("pagehide", pageHide); document.addEventListener("visibilitychange", visibility)
    return () => {
      epoch++; controller?.abort(); stopCareAudio(); subscription.unsubscribe(); clearInterval(interval)
      window.removeEventListener("focus", foreground); window.removeEventListener("online", foreground); window.removeEventListener("offline", offline)
      window.removeEventListener("pageshow", pageShow); window.removeEventListener("pagehide", pageHide); document.removeEventListener("visibilitychange", visibility)
    }
  }, [retry])
  function leave() { document.documentElement.dataset.wellbeingAccess = "blocked"; leaving.current = true; stopCareAudio(); setContext(null); setEnabled(false); if (host.current) host.current.hidden = true }
  return <Screen id="bienestar" style={famTheme(null)}>
    <form hidden id="personal-logout" action="/logout" method="post" onSubmit={leave}><input type="hidden" name="care" value="1" /></form>
    <FloatingPills logoutForm="personal-logout" logoutText="Se descarta lo que no guardaste. La próxima vez que entres vas a necesitar tu mail y contraseña. Se desactivan los avisos de esta cuenta en este navegador." />
    <Topbar logo="bata gris · tu espacio" title="¿Cómo estás vos?" sub="solo vos ves esto" aside={<div style={{ display: "flex", gap: 8, flexShrink: 0, marginTop: 34 }}><a href="/cuidado/perfil" onClick={leave} style={{ background: "rgba(20,15,35,.07)", border: "1px solid rgba(20,15,35,.12)", color: "var(--muted)", borderRadius: "var(--rs)", padding: "6px 12px", fontFamily: "inherit", fontSize: "0.8125rem", cursor: "pointer", textDecoration: "none" }}>✏️ editar perfil</a></div>} />
    {!enabled && <main className="scroll"><div className="abar a-rose"><div><div className="as" role={message ? "alert" : "status"}>{message || "Comprobando tu acceso personal…"}</div>{message && <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button type="button" className="btn b-out" onClick={() => setRetry(n => n + 1)}>Reintentar acceso</button><a className="btn b-out" href="/login?care=1" style={{ textAlign: "center", textDecoration: "none" }}>Volver a ingresar</a></div>}</div></div></main>}
    <div ref={host} hidden={!enabled} inert={!enabled} style={{ display: enabled ? "contents" : undefined }}>
      {context && <Bienestar key={`b:${context.profile.userId}`} context={context} enabled={enabled} profile={profile} onContext={reloadContext} />}
      {context && <details className="proto-legacy" style={{ margin: "0 18px 96px", fontSize: "0.8125rem", color: "var(--muted)" }}>
        <summary style={{ cursor: "pointer", padding: "10px 0" }}>historial, notas privadas y ajustes de tu espacio</summary>
        <WellbeingPanel key={context.profile.userId} context={context} enabled={enabled} onDenied={denied} onContext={setContext} />
      </details>}
    </div>
    <Bnav active={null} yo={people.yo} familiares={people.familiares} current="yo" hrefFor={c => c === "yo" ? "/cuidado" : `/cuidado/${c}`} />
  </Screen>
}
