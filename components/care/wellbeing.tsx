"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { BookOpen, ChevronRight, Lock, Pencil } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { wellbeingContextSchema, type WellbeingContext } from "@/lib/care/wellbeing"
import { stopCareAudio } from "./care-audio"
import { WellbeingPanel } from "./wellbeing-panel"
import { CheckinVoice, Ingresos, MedicoCabecera, Recordatorios, SaludPropia, SobreVos, SosCard, TusControles } from "./sections/bienestar"
import { SobrecargaEntrada, SobrecargaEscala, SobrecargaHistorial, recordatorioEscala, useBurden } from "./sections/sobrecarga"
import { TEXTOS as ZARIT } from "@/lib/care/zarit"
import { SemanaPantalla, SemanaTarjeta, useSemana } from "./sections/semana"
import { Card, CardTitle, Note, PageHead, ScreenBody } from "./sections/ui"
import { CARE_LEAVE } from "./frame/access"
import { usePersonalProfile } from "./proto/profile"

export function CareWellbeing({ view = "hoy" }: { view?: "hoy" | "perfil" | "sobrecarga" | "sobrecarga-historial" | "semana" }) {
  const [context, setContext] = useState<WellbeingContext | null>(null), [enabled, setEnabled] = useState(false), [message, setMessage] = useState("")
  const [retry, setRetry] = useState(0), leaving = useRef(false), host = useRef<HTMLDivElement>(null)
  const profile = usePersonalProfile(enabled)
  // CU-10: escala de sobrecarga (Zarit). Mismo ciclo de acceso privado que el resto de Bienestar.
  const burden = useBurden(enabled)
  // C2 (ADR-038): check-in semanal «¿Cómo fue tu semana?», también privado.
  const semana = useSemana(enabled)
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
  const gustos = profile.data?.gustos ?? []
  const zona = context?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const escala = view === "sobrecarga" || view === "sobrecarga-historial"
  const recordatorio = recordatorioEscala(profile, burden, zona)
  const tab = (href: string, label: string, on: boolean) => <Link href={href} aria-current={on ? "page" : undefined} className={`cuidado-nav-item flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-center text-[0.9375rem] ${on ? "bg-care-surface font-medium shadow-sm ring-1 ring-care-line-strong" : "text-care-muted"}`}>{label}</Link>
  return <ScreenBody wide>
    {view === "semana" ? <PageHead title="¿Cómo fue tu semana?" sub="Check-in semanal · 1 minuto" back={{ href: "/cuidado/bienestar", label: "Bienestar" }} /> : escala ? <PageHead title={view === "sobrecarga" ? ZARIT.titulo : ZARIT.historial.titulo} sub="Solo vos ves esto" back={view === "sobrecarga" ? { href: "/cuidado/bienestar/perfil", label: "Mi perfil de bienestar" } : { href: "/cuidado/bienestar/sobrecarga", label: ZARIT.titulo }} /> : <>
    <PageHead title="¿Cómo estás vos?" sub="Solo vos ves esto" actions={<Link href="/cuidado/perfil" onClick={leave} className="cuidado-btn-ghost text-[0.9375rem]"><Pencil className="h-4 w-4" aria-hidden="true" />Editar mi perfil</Link>} />
    <nav aria-label="Secciones de Bienestar" className="flex gap-1 rounded-2xl border border-care-line bg-care-bg2 p-1">{tab("/cuidado/bienestar", "Hoy", view === "hoy")}{tab("/cuidado/bienestar/perfil", "Mi perfil de bienestar", view === "perfil")}</nav></>}
    {!enabled && (message ? <div role="alert" className="space-y-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4"><p className="text-[0.9375rem]">{message}</p><div className="flex flex-wrap gap-2"><button type="button" className="cuidado-btn-outline" onClick={() => setRetry(n => n + 1)}>Reintentar acceso</button><a className="cuidado-btn-outline" href="/login?care=1">Volver a ingresar</a></div></div> : <div className="space-y-3"><div className="cuidado-card space-y-3 p-5" aria-hidden="true"><div className="cuidado-skel h-4 w-1/3" /><div className="cuidado-skel h-12 w-full" /><div className="cuidado-skel h-12 w-full" /></div><p role="status" className="text-center text-[0.9375rem] text-care-muted">Cargando tu espacio personal…</p></div>)}
    <div ref={host} hidden={!enabled} inert={!enabled} style={{ display: enabled ? "contents" : undefined }}>
      {context && view === "hoy" && <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5"><CheckinVoice /><WellbeingPanel key={`hoy:${context.profile.userId}`} mode="hoy" gustos={gustos} context={context} enabled={enabled} onDenied={denied} onContext={setContext} /></div>
        <div className="min-w-0 space-y-5"><SemanaTarjeta s={semana} /><SosCard pais={profile.data?.pais} /><SobrecargaEntrada key={`zb-hoy:${context.profile.userId}`} profile={profile} burden={burden} zona={zona} /><Card label="bi-notas"><CardTitle id="bi-notas" icon={BookOpen}>Tus notas privadas</CardTitle><p className="mt-2 text-care-muted">Están en el Diario. Solo vos las ves.</p><Link href="/cuidado/diario" className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]">Ir a tus notas<ChevronRight className="h-5 w-5" aria-hidden="true" /></Link></Card><Note icon={Lock}>Este espacio es de tu cuenta. No se comparte con integrantes del círculo ni personal médico por los permisos de la aplicación. No evalúa cómo cuidás.</Note></div>
      </div>}
      {context && view === "perfil" && <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5"><SobreVos profile={profile} /><SaludPropia profile={profile} /><TusControles profile={profile} /><SobrecargaEntrada key={`zb-perfil:${context.profile.userId}`} profile={profile} burden={burden} zona={zona} /></div>
        <div className="min-w-0 space-y-5"><Recordatorios escala={recordatorio} /><MedicoCabecera profile={profile} /><Ingresos profile={profile} /><WellbeingPanel key={`aj:${context.profile.userId}`} mode="ajustes" context={context} enabled={enabled} onDenied={denied} onContext={setContext} /></div>
      </div>}
      {context && view === "sobrecarga" && <div className="max-w-2xl"><SobrecargaEscala key={`zb:${context.profile.userId}`} profile={profile} burden={burden} pais={profile.data?.pais} /></div>}
      {context && view === "semana" && <div className="max-w-2xl"><SemanaPantalla s={semana} pais={profile.data?.pais} /></div>}
      {context && view === "sobrecarga-historial" && <div className="max-w-3xl"><SobrecargaHistorial key={`zbh:${context.profile.userId}`} profile={profile} burden={burden} zona={zona} /></div>}
    </div>
  </ScreenBody>
}
