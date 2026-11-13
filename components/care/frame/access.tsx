"use client"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createClient } from "@/lib/supabase/client"
import { carePatientSummarySchema, careSessionSchema, type CarePatientSummary, type CareSession } from "@/lib/care/contracts"
import { SYSTEM_PROMPT_END, systemPromptActive } from "../system-prompt"
import { stopCareAudio } from "../care-audio"
import { carePeople } from "../proto/people"

// Comprobación de acceso del portal (CU-02), una sola para todo el marco: vive en el layout, así
// moverse dentro de la misma cuenta no vuelve a mostrar «Comprobando tu acceso…». Se repite cada
// 15 s y al volver al frente; mientras no se puede comprobar, el contenido queda oculto e inerte.

export const CARE_LEAVE = "care-leave"
// Código interno: el marco muestra su propio aviso traducido cuando `error` no está vacío.
const OFFLINE = "offline"
type Target = { circleId: string | null; noticeId: string | null }
type View = { session: CareSession; circle: CarePatientSummary | null; account: string | null }

type Access = {
  view: View | null
  /** Persona pedida por la pantalla actual (null: espacio propio o pantallas personales). */
  target: Target
  verified: boolean
  error: string
  people: ReturnType<typeof carePeople>
  request: (target: Target | null) => void
  retry: () => void
  denied: () => void
  leave: () => void
}
const AccessContext = createContext<Access | null>(null)
export function useCareAccess() {
  const value = useContext(AccessContext)
  // i18n-ignore: error de programación, no se muestra
  if (!value) throw Error("useCareAccess fuera del portal de cuidado")
  return value
}

/** Una pantalla pide su persona; la vista solo se entrega cuando coincide con lo comprobado. */
export function useCareView(circleId: string | null, noticeId: string | null) {
  const access = useCareAccess()
  const { request } = access
  useEffect(() => {
    request({ circleId, noticeId })
    return () => request(null)
  }, [circleId, noticeId, request])
  const view = access.view && (access.view.circle?.circleId ?? null) === circleId ? access.view : null
  return { ...access, view }
}

export function CareAccessProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View | null>(null)
  const [verified, setVerified] = useState(false)
  const [error, setError] = useState("")
  const [retries, setRetries] = useState(0)
  const [target, setTarget] = useState<Target>({ circleId: null, noticeId: null })
  const leaving = useRef(false)
  const latest = useRef<View | null>(null)
  useEffect(() => {
    latest.current = view
  }, [view])

  const request = useCallback((next: Target | null) => {
    setTarget((t) => {
      const value = next ?? { circleId: null, noticeId: null }
      return t.circleId === value.circleId && t.noticeId === value.noticeId ? t : value
    })
  }, [])
  const retry = useCallback(() => setRetries((v) => v + 1), [])
  const denied = useCallback(() => {
    setVerified(false)
    setView(null)
    setRetries((v) => v + 1)
  }, [])
  const leave = useCallback(() => {
    leaving.current = true
    stopCareAudio()
    setVerified(false)
    setView(null)
    window.dispatchEvent(new Event(CARE_LEAVE))
  }, [])

  useEffect(() => {
    const { circleId, noticeId } = target
    let sequence = 0,
      controller: AbortController | undefined
    let account: string | null = latest.current?.account ?? null
    function hide() {
      sequence++
      controller?.abort()
      setVerified(false)
    }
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
          const res = await fetch(url, { cache: "no-store", signal: requestController.signal })
          // i18n-ignore: los errores de esta lectura no se muestran (catch más abajo)
          if (leaving.current || sequence !== current) throw Error("Contexto anterior")
          if (res.status === 401) {
            setView(null)
            window.location.replace(`/login?care=1${noticeId ? `&next=${encodeURIComponent(`/cuidado/avisos/${noticeId}`)}` : ""}`)
            // i18n-ignore: interno, no se muestra
            throw Error("Sesión no disponible")
          }
          if (res.status === 404 && circleId) {
            setView(null)
            window.location.replace("/cuidado")
            // i18n-ignore: interno, no se muestra
            throw Error("Acceso no disponible")
          }
          if (!res.ok) throw Error(OFFLINE)
          return res.json()
        }
        const [session, patient] = await Promise.all([read("/api/care/session"), circleId ? read(`/api/care/circles/${circleId}`) : Promise.resolve(null)])
        if (!leaving.current && sequence === current) {
          const parsed = careSessionSchema.parse(session)
          const selected = patient ? carePatientSummarySchema.parse(patient) : null
          // i18n-ignore: interno, no se muestra
          if (selected && !parsed.patients.some((p) => p.circleId === selected.circleId && p.patientId === selected.patientId)) throw Error("El contexto cambió")
          const owner = parsed.profile?.userId ?? null
          // Otra cuenta en el mismo navegador descarta todo lo montado (clave del contenido).
          if (account && account !== owner) setView(null)
          account = owner
          setView({ session: parsed, circle: selected, account: owner })
          setVerified(true)
        }
      } catch {
        if (!leaving.current && sequence === current) {
          setVerified(false)
          setError(OFFLINE)
        }
      } finally {
        clearTimeout(timeout)
      }
    }
    // Con la sesión recién comprobada, cambiar de pantalla o de persona no oculta nada: la persona
    // figura entre los vínculos vigentes y su círculo se vuelve a comprobar en segundo plano.
    const known = latest.current
    void verify(Boolean(known && (!circleId || known.session.patients.some((p) => p.circleId === circleId))))
    // Un permiso del sistema no es salir de la app: se vuelve a comprobar sin ocultar.
    const foreground = () => void verify(systemPromptActive())
    const visibility = () => {
      if (document.visibilityState !== "hidden") foreground()
      else if (!systemPromptActive()) hide()
    }
    const promptEnd = () => void verify(true)
    const offline = () => {
      hide()
      setError(OFFLINE)
    }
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
  }, [target, retries])

  // La vista de la persona pedida: la comprobada o, si figura en la sesión, la de su vínculo.
  const want = target.circleId
  const current = useMemo(() => {
    if (!view || (view.circle?.circleId ?? null) === want) return view
    const listed = want ? view.session.patients.find((p) => p.circleId === want) : null
    return want && !listed ? null : { ...view, circle: listed ?? null }
  }, [view, want])
  const patients = view?.session.patients
  const people = useMemo(() => carePeople(patients ?? []), [patients])
  const value = useMemo<Access>(
    () => ({ view: current, target, verified: verified && current !== null, error, people, request, retry, denied, leave }),
    [current, target, verified, error, people, request, retry, denied, leave],
  )
  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
}
