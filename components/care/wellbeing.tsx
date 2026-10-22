"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Pencil } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { wellbeingContextSchema, type WellbeingContext } from "@/lib/care/wellbeing"
import { stopCareAudio } from "./care-audio"
import { WellbeingPanel } from "./wellbeing-panel"
import { Bienestar } from "./proto/bienestar"
import { Screen, Topbar } from "./proto/shell"
import { CARE_LEAVE } from "./frame/access"
import { usePersonalProfile } from "./proto/profile"

export function CareWellbeing() {
  const [context, setContext] = useState<WellbeingContext | null>(null), [enabled, setEnabled] = useState(false), [message, setMessage] = useState("")
  const [retry, setRetry] = useState(0), leaving = useRef(false), host = useRef<HTMLDivElement>(null)
  const profile = usePersonalProfile(enabled)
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
  // «Salir» vive en el marco: al confirmar, el espacio privado se descarta antes de enviar.
  useEffect(() => {
    const onLeave = () => { document.documentElement.dataset.wellbeingAccess = "blocked"; leaving.current = true; stopCareAudio(); if (host.current) { host.current.hidden = true; host.current.inert = true } }
    window.addEventListener(CARE_LEAVE, onLeave)
    return () => window.removeEventListener(CARE_LEAVE, onLeave)
  }, [])
  return <Screen id="bienestar">
    <Topbar title="¿Cómo estás vos?" sub="Solo vos ves esto" aside={<Link href="/cuidado/perfil" onClick={leave} className="cuidado-btn-ghost shrink-0 text-[0.9375rem]"><Pencil className="h-4 w-4" aria-hidden="true" />Editar perfil</Link>} />
    {!enabled && <div className="scroll">{message ? <div role="alert" className="space-y-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4"><p className="text-[0.9375rem]">{message}</p><div className="flex flex-wrap gap-2"><button type="button" className="cuidado-btn-outline" onClick={() => setRetry(n => n + 1)}>Reintentar acceso</button><a className="cuidado-btn-outline" href="/login?care=1">Volver a ingresar</a></div></div> : <div className="space-y-3"><div className="cuidado-card space-y-3 p-5" aria-hidden="true"><div className="cuidado-skel h-4 w-1/3" /><div className="cuidado-skel h-12 w-full" /><div className="cuidado-skel h-12 w-full" /></div><p role="status" className="text-center text-[0.9375rem] text-care-muted">Cargando tu espacio personal…</p></div>}</div>}
    <div ref={host} hidden={!enabled} inert={!enabled} style={{ display: enabled ? "contents" : undefined }}>
      {context && <Bienestar key={`b:${context.profile.userId}`} context={context} enabled={enabled} profile={profile} onContext={reloadContext} />}
      {context && <details className="proto-legacy" style={{ margin: "0 18px 96px", fontSize: "0.8125rem", color: "var(--muted)" }}>
        <summary style={{ cursor: "pointer", padding: "10px 0" }}>historial, notas privadas y ajustes de tu espacio</summary>
        <WellbeingPanel key={context.profile.userId} context={context} enabled={enabled} onDenied={denied} onContext={setContext} />
      </details>}
    </div>
  </Screen>
}
