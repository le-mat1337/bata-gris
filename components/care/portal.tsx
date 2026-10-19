/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { createClient } from "@/lib/supabase/client"
import { CareCoordination } from "./coordination-panel"
import { CareInstructions } from "./instructions-panel"
import { CareNewsPanel } from "./news-panel"
import { CareSummariesPanel } from "./summaries-panel"
import { CareAssistanceProvider } from "./assistance-provider"
import { CareReminders } from "./reminders-panel"
import { ReminderOpening } from "./reminder-opening"
import { Heart, House, BriefcaseBusiness } from "lucide-react"
import {
  carePatientSummarySchema,
  careSessionSchema,
  type CareSession,
  type CarePatientSummary,
} from "@/lib/care/contracts"
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog"
const colors = [
  ["#7B6FD4", "#6353BE", "rgba(123,111,212,.16)"],
  ["#C4537E", "#9D315A", "rgba(196,83,126,.16)"],
  ["#3CA064", "#277849", "rgba(60,160,100,.16)"],
  ["#6478DC", "#4A5FC4", "rgba(100,120,220,.16)"],
]
function palette(p: CarePatientSummary, index: number): CSSProperties {
  const [accent, ink, wash] =
    p.role === "patient" ? ["#211a2e", "#211a2e", "#EFEBF7"] : colors[index % colors.length]
  return {
    "--circle-accent": accent,
    "--circle-ink": ink,
    "--circle-wash": wash,
    "--care-accent": ink,
    "--care-wash": wash,
  } as CSSProperties
}
type View = { session: CareSession; patient: CarePatientSummary | null } | null
export function CarePortal({ circleId, work, noticeId }: { circleId?: string; work: string | null; noticeId?: string }) {
  const [view, setView] = useState<View>(null),
    [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const leaving=useRef(false)
  const [verified, setVerified] = useState(false)
  const denied = useCallback(() => {
    setVerified(false)
    setView(null)
    setRetry((v) => v + 1)
  }, [])
  useEffect(() => {
    let sequence = 0,
      controller: AbortController | undefined
    function hide() {
      sequence++
      controller?.abort()
      setVerified(false)
    }
    let account: string | null = null
    async function verify(background = false) {
      if (leaving.current || document.visibilityState === "hidden") return
      sequence++
      controller?.abort()
      if (!background) setVerified(false)
      setError("")
      const current = sequence
      controller = new AbortController()
      const requestController = controller
      const timeout = setTimeout(() => requestController.abort(), 8000)
      try {
        const read = async (url: string) => {
          const res = await fetch(url, {
            cache: "no-store",
            signal: requestController.signal,
          })
          if (leaving.current || sequence !== current) throw Error("Contexto anterior")
          if (res.status === 401) {
            setView(null)
            window.location.replace(`/login?care=1${noticeId?`&next=${encodeURIComponent(`/cuidado/avisos/${noticeId}`)}`:""}`)
            throw Error("Sesión no disponible")
          }
          if (res.status === 404 && circleId) {
            setView(null)
            window.location.replace("/cuidado")
            throw Error("Acceso no disponible")
          }
          if (!res.ok)
            throw Error("No pudimos comprobar tu acceso. Reintentá cuando tengas conexión.")
          return res.json()
        }
        const [session, patient] = await Promise.all([
          read("/api/care/session"),
          circleId ? read(`/api/care/circles/${circleId}`) : Promise.resolve(null),
        ])
        if (!leaving.current && sequence === current) {
          const parsed = careSessionSchema.parse(session)
          const selected = patient ? carePatientSummarySchema.parse(patient) : null
          if (
            selected &&
            !parsed.patients.some(
              (p) => p.circleId === selected.circleId && p.patientId === selected.patientId,
            )
          )
            throw Error("El contexto cambió")
          if (account && account !== parsed.profile?.userId) setView(null)
          account = parsed.profile?.userId ?? null
          setView({
            session: parsed,
            patient: selected,
          })
          setVerified(true)
        }
      } catch {
        if (!leaving.current && sequence === current) {
          setVerified(false)
          setError("No pudimos comprobar tu acceso. Reintentá cuando tengas conexión.")
        }
      } finally {
        clearTimeout(timeout)
      }
    }
    const foreground = () => void verify()
    const visibility = () => (document.visibilityState === "hidden" ? hide() : foreground())
    const offline = () => {
      hide()
      setError("No pudimos comprobar tu acceso. Reintentá cuando tengas conexión.")
    }
    void verify()
    const interval = setInterval(() => void verify(true), 15000)
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (account && session?.user.id !== account)) {
        hide()
        setView(null)
        account = session?.user.id ?? null
        foreground()
      }
    })
    window.addEventListener("focus", foreground)
    window.addEventListener("online", foreground)
    window.addEventListener("offline", offline)
    window.addEventListener("pageshow", foreground)
    window.addEventListener("pagehide", hide)
    document.addEventListener("visibilitychange", visibility)
    return () => {
      sequence++
      controller?.abort()
      clearInterval(interval)
      subscription.unsubscribe()
      window.removeEventListener("focus", foreground)
      window.removeEventListener("online", foreground)
      window.removeEventListener("offline", offline)
      window.removeEventListener("pageshow", foreground)
      window.removeEventListener("pagehide", hide)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [circleId, retry, noticeId])
  const patients = verified ? (view?.session.patients ?? []) : [],
    patient = verified ? view?.patient : null
  const style = patient
    ? palette(
        patient,
        Math.max(
          0,
          patients.findIndex((p) => p.circleId === patient.circleId),
        ),
      )
    : undefined
  return (
    <div className="care-portal" style={style}>
      <header className="care-topbar">
        <div>
          <div className="care-logo">bata gris</div>
          <h1 className="care-title">{patient ? `Info de ${patient.name}` : "Mi cuidado"}</h1>
          <p className="care-sub">{patient ? "perfil de cuidado" : "Tu espacio de cuidado"}</p>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button className="care-exit">Salir</button>
          </AlertDialogTrigger>
          <AlertDialogContent className="care-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle>Cerrar sesión</AlertDialogTitle>
              <AlertDialogDescription>
                La próxima vez que entres vas a necesitar tu email y contraseña. Se desactivarán los avisos de esta cuenta en este navegador. Los otros dispositivos conservan sus preferencias. Un aviso ya en tránsito puede aparecer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Seguir acá</AlertDialogCancel>
              <AlertDialogAction asChild>
                <button type="submit" form="care-logout">
                  Cerrar sesión
                </button>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <form hidden id="care-logout" action="/logout" method="post" onSubmit={() => {leaving.current=true;setVerified(false);setView(null)}}>
          <input type="hidden" name="care" value="1" />
        </form>
      </header>
      <main className="care-content" id="care-content" aria-busy={!verified && !error}>
        {!verified && !error && (
          <p className="care-note" role="status">
            Comprobando tu acceso…
          </p>
        )}
        {error && (
          <div className="care-card">
            <p className="care-alert" role="alert">
              {error}
            </p>
            <button className="care-btn" onClick={() => setRetry((v) => v + 1)}>
              Reintentar
            </button>
          </div>
        )}
        {view && (
          <div hidden={!verified} inert={!verified}>
            {view.session.profile && <section className="care-card">
              <h2 className="care-label">Tu espacio personal</h2>
              <p className="care-note">Cómo estás vos y tus notas privadas, independientemente de la persona que cuidás.</p>
              <a className="care-btn care-btn-outline" href="/cuidado/bienestar">Abrir tu espacio</a>
            </section>}
            {view.session.patients.length > 0 ? (
              <>
                <nav className="care-selector" aria-label="Elegir paciente">
                  {view.session.patients.map((p, index) => (
                    <a
                      key={p.circleId}
                      className="care-circle-link"
                      style={palette(p, index)}
                      href={`/cuidado/${p.circleId}`}
                      aria-current={p.circleId === circleId ? "page" : undefined}
                      aria-label={`${p.role === "patient" ? "Mi cuidado" : "Cuido a"}: ${p.name}, ${p.hospitalName}`}
                    >
                      <span className="care-circle">{p.role === "patient" ? "Yo" : p.name}</span>
                      <span>{p.role === "patient" ? "Mi cuidado" : "Cuido a…"}</span>
                    </a>
                  ))}
                </nav>
                <p className="care-selector-hint">Tocá un círculo para ver esa persona</p>
                {view.patient ? (
                  <CareAssistanceProvider key={`${view.session.profile?.userId}:${view.patient.circleId}`} circle={view.patient.circleId} enabled={verified} onDenied={denied}>
                    <a className="care-back" href="/cuidado">
                      ← Volver a mis pacientes
                    </a>
                    <section className="care-card care-detail" aria-label="Identidad del paciente">
                      <p className="care-label">Tu acceso</p>
                      <h2>{view.patient.name}</h2>
                      <dl>
                        {view.patient.birthDate && (
                          <div>
                            <dt>Nacimiento</dt>
                            <dd>{view.patient.birthDate.split("-").reverse().join("/")}</dd>
                          </div>
                        )}
                        <div>
                          <dt>Hospital</dt>
                          <dd>{view.patient.hospitalName}</dd>
                        </div>
                        <div>
                          <dt>Tu vínculo</dt>
                          <dd>
                            {view.patient.role === "patient"
                              ? "Mi cuidado · paciente"
                              : "Cuido a… · persona cuidadora"}
                          </dd>
                        </div>
                      </dl>
                      <p className="care-alert care-enabled">
                        ✓ Tu acceso de cuidado está habilitado.
                      </p>
                      <p className="care-note">
                        Para revisar tus vínculos, contactá a administración.
                      </p>
                    </section>
                    {noticeId&&<ReminderOpening id={noticeId} enabled={verified} onDenied={denied}/>}
                    <a className="care-btn care-btn-outline" href="#recordatorios">Mis recordatorios</a>
                    <CareCoordination key={`circle:${view.session.profile?.userId}:${view.patient.circleId}`} patient={view.patient} enabled={verified} onDenied={denied}/>
                    <CareInstructions
                      key={`${view.session.profile?.userId}:${view.patient.circleId}`}
                      patient={view.patient}
                      enabled={verified}
                      onDenied={denied}
                    />
                    <CareReminders patient={view.patient} enabled={verified} onDenied={denied}/>
                    <nav className="care-actions" aria-label="Preparación de consulta">
                      <a className="care-btn care-btn-outline" href="#novedades">Observaciones y preguntas</a>
                      <a className="care-btn care-btn-outline" href="#resumen">Preparar consulta</a>
                    </nav>
                    <CareNewsPanel key={`news:${view.session.profile?.userId}:${view.patient.circleId}`} patient={view.patient} enabled={verified} onDenied={denied}/>
                    <CareSummariesPanel key={`summaries:${view.session.profile?.userId}:${view.patient.circleId}`} patient={view.patient} enabled={verified} onDenied={denied}/>
                  </CareAssistanceProvider>
                ) : (
                  <>
                    <h2 className="care-label">Mis pacientes</h2>
                    <div className="care-list">
                      {view.session.patients.map((p, index) => (
                        <a
                          className="care-card care-patient-link"
                          style={palette(p, index)}
                          key={p.circleId}
                          href={`/cuidado/${p.circleId}`}
                        >
                          <span className="care-circle" aria-hidden="true">
                            {p.role === "patient" ? "Yo" : p.name.charAt(0)}
                          </span>
                          <div>
                            <strong>{p.name}</strong>
                            <span>{p.hospitalName}</span>
                            <span>{p.role === "patient" ? "Mi cuidado" : "Cuido a…"}</span>
                          </div>
                        </a>
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : (
              <section className="care-card care-detail">
                <Heart aria-hidden="true" />
                <h2>No tenés accesos de cuidado habilitados</h2>
                <p className="care-sub">Contactá a administración para revisar tus vínculos.</p>
              </section>
            )}
          </div>
        )}
      </main>
      <nav className="care-nav" aria-label="Navegación de cuidado">
        <a href="/cuidado" aria-current={!circleId ? "page" : undefined}>
          <House aria-hidden="true" />
          Mi cuidado
        </a>
        {verified && view?.session.profile && <a href="/cuidado/bienestar"><Heart aria-hidden="true" />Tu espacio</a>}
        {patients.length > 0 && (
          <div className="care-nav-circles" aria-label="Cambiar paciente">
            {patients.map((p, index) => (
              <a
                key={p.circleId}
                className="care-nav-person"
                style={palette(p, index)}
                href={`/cuidado/${p.circleId}`}
                aria-current={p.circleId === circleId ? "page" : undefined}
                aria-label={`Abrir ${p.name}, ${p.hospitalName}`}
              >
                <span>{p.role === "patient" ? "Yo" : p.name.charAt(0)}</span>
              </a>
            ))}
          </div>
        )}
        {work && (
          <a href={work}>
            <BriefcaseBusiness aria-hidden="true" />
            Ir al trabajo
          </a>
        )}
        {patient && <a href="#novedades" aria-label="Ir a novedades">Novedades</a>}
        {patient && <a href="#resumen" aria-label="Ir al resumen">Resumen</a>}
      </nav>
    </div>
  )
}
