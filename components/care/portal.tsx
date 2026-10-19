"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { SYSTEM_PROMPT_END, systemPromptActive } from "./system-prompt"
import { carePeople } from "./proto/people"
import { FloatingPills, Screen, Topbar } from "./proto/shell"
import { InicioCirculo, InicioYo } from "./proto/inicio"
import { Diario } from "./proto/diario"
import { Gastos } from "./proto/gastos"
import {
  carePatientSummarySchema,
  careSessionSchema,
  type CareSession,
  type CarePatientSummary,
} from "@/lib/care/contracts"
type View = { session: CareSession; patient: CarePatientSummary | null } | null
export type CareScreen = "inicio" | "diario" | "gastos"
export function CarePortal({ circleId, work, noticeId, screen = "inicio", startNew = false }: { circleId?: string; work: string | null; noticeId?: string; screen?: CareScreen; startNew?: boolean }) {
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
    // A permission prompt is not leaving the app: revalidate quietly and keep the view enabled.
    const foreground = () => void verify(systemPromptActive())
    const visibility = () => {
      if (document.visibilityState !== "hidden") foreground()
      else if (!systemPromptActive()) hide()
    }
    const promptEnd = () => void verify(true)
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
    window.addEventListener(SYSTEM_PROMPT_END, promptEnd)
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
      window.removeEventListener(SYSTEM_PROMPT_END, promptEnd)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [circleId, retry, noticeId])
  // La vista se conserva montada (oculta e inerte) mientras se vuelve a comprobar el acceso,
  // para no perder formularios abiertos; sin permiso vigente no se muestra ni opera.
  const patients = view?.session.patients ?? []
  const people = carePeople(patients)
  const logout = (
    <form hidden id="care-logout" action="/logout" method="post" onSubmit={() => {leaving.current=true;setVerified(false);setView(null)}}>
      <input type="hidden" name="care" value="1" />
    </form>
  )
  const common = { people, profileName: view?.session.profile?.name ?? null, work, enabled: verified, logoutForm: "care-logout" }
  const own = !circleId ? people.yo : null
  const patient = view?.patient ?? own
  const person = patient ? [people.yo, ...people.familiares].find((p) => p?.circleId === patient.circleId) : null
  const content = view && (
    <div hidden={!verified} inert={!verified} style={{ display: verified ? "contents" : undefined }}>
      {screen === "diario" ? (
        <Diario people={people} person={person ?? null} patient={patient ?? null} enabled={verified} onDenied={denied} work={work} logoutForm="care-logout" profileName={common.profileName} startNew={startNew} />
      ) : screen === "gastos" ? (
        <Gastos people={people} person={person ?? null} patient={patient ?? null} work={work} logoutForm="care-logout" />
      ) : patient && person ? (
        <InicioCirculo key={`${view.session.profile?.userId}:${patient.circleId}`} {...common} patient={patient} person={person} noticeId={noticeId} onDenied={denied} />
      ) : (
        <InicioYo {...common} />
      )}
    </div>
  )
  return (
    <>
      {logout}
      {content}
      {!verified && (
        <Screen id="inicio">
          <FloatingPills back={false} work={work} logoutForm="care-logout" />
          <Topbar title="Hola" sub="bienvenida" titleId="ini-n" subId="ini-s" />
          <main className="scroll" aria-busy={!error}>
            {!error && (
              <p className="t-sub" role="status" style={{ textAlign: "center", padding: "24px 0" }}>
                Comprobando tu acceso…
              </p>
            )}
            {error && (
              <div className="abar a-rose" role="alert">
                <div>
                  <div className="as">{error}</div>
                  <button type="button" className="btn b-out" style={{ marginTop: 10, fontSize: "0.9375rem" }} onClick={() => setRetry((v) => v + 1)}>
                    Reintentar
                  </button>
                </div>
              </div>
            )}
          </main>
        </Screen>
      )}
    </>
  )
}
