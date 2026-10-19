/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation discards private drafts. */
"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Heart, House } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { wellbeingContextSchema, type WellbeingContext } from "@/lib/care/wellbeing"
import { stopCareAudio } from "./care-audio"
import { WellbeingPanel } from "./wellbeing-panel"
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog"

export function CareWellbeing() {
  const [context, setContext] = useState<WellbeingContext | null>(null), [enabled, setEnabled] = useState(false), [message, setMessage] = useState("")
  const [retry, setRetry] = useState(0), leaving = useRef(false), host = useRef<HTMLDivElement>(null)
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
  return <div className="care-portal care-wellbeing">
    <header className="care-topbar"><div><div className="care-logo">bata gris · tu espacio</div><h1 className="care-title">¿Cómo estás vos?</h1><p className="care-sub">Bienestar personal privado</p></div>
      <AlertDialog><AlertDialogTrigger asChild><button className="care-exit">Salir</button></AlertDialogTrigger>
        <AlertDialogContent className="care-dialog"><AlertDialogTitle>Cerrar sesión</AlertDialogTitle><AlertDialogDescription>Se descarta lo que no guardaste y se detiene la lectura. Se desactivan los avisos de esta cuenta en este navegador; los otros dispositivos conservan sus preferencias.</AlertDialogDescription><AlertDialogFooter><AlertDialogCancel>Seguir acá</AlertDialogCancel><AlertDialogAction asChild><button type="submit" form="personal-logout">Cerrar sesión</button></AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
      <form hidden id="personal-logout" action="/logout" method="post" onSubmit={leave}><input type="hidden" name="care" value="1" /></form>
    </header>
    <main id="care-content" className="care-content">
      {!enabled && <section className="care-card"><p role={message ? "alert" : "status"}>{message || "Comprobando tu acceso personal…"}</p>{message && <div className="care-actions"><button className="care-btn" onClick={() => setRetry(n => n + 1)}>Reintentar acceso</button><a href="/login?care=1">Volver a ingresar</a></div>}</section>}
      <div ref={host} hidden={!enabled} inert={!enabled}>
        {context && <WellbeingPanel key={context.profile.userId} context={context} enabled={enabled} onDenied={denied} onContext={setContext} />}
      </div>
    </main>
    <nav className="care-nav" aria-label="Navegación personal"><a href="/cuidado" onClick={leave}><House aria-hidden="true" />Mi cuidado</a><a href="/cuidado/bienestar" aria-current="page" onClick={leave}><Heart aria-hidden="true" />Tu espacio</a></nav>
  </div>
}
