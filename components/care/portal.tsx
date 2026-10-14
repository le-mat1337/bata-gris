/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { useEffect, useState, type CSSProperties } from "react"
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
  ["#C4537E", "#B23D68", "rgba(196,83,126,.16)"],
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
export function CarePortal({ circleId, work }: { circleId?: string; work: string | null }) {
  const [view, setView] = useState<View>(null),
    [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let sequence = 0,
      controller: AbortController | undefined
    function hide() {
      sequence++
      controller?.abort()
      setView(null)
    }
    async function verify() {
      if (document.visibilityState === "hidden") return
      hide()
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
          if (res.status === 401) {
            window.location.replace("/login?care=1")
            throw Error("Sesión no disponible")
          }
          if (res.status === 404 && circleId) {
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
        if (sequence === current)
          setView({
            session: careSessionSchema.parse(session),
            patient: patient ? carePatientSummarySchema.parse(patient) : null,
          })
      } catch {
        if (sequence === current) {
          setView(null)
          setError("No pudimos comprobar tu acceso. Reintentá cuando tengas conexión.")
        }
      } finally {
        clearTimeout(timeout)
      }
    }
    const visibility = () => (document.visibilityState === "hidden" ? hide() : void verify())
    const offline = () => {
      hide()
      setError("No pudimos comprobar tu acceso. Reintentá cuando tengas conexión.")
    }
    void verify()
    const interval = setInterval(() => void verify(), 15000)
    window.addEventListener("focus", verify)
    window.addEventListener("online", verify)
    window.addEventListener("offline", offline)
    window.addEventListener("pageshow", verify)
    window.addEventListener("pagehide", hide)
    document.addEventListener("visibilitychange", visibility)
    return () => {
      sequence++
      controller?.abort()
      clearInterval(interval)
      window.removeEventListener("focus", verify)
      window.removeEventListener("online", verify)
      window.removeEventListener("offline", offline)
      window.removeEventListener("pageshow", verify)
      window.removeEventListener("pagehide", hide)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [circleId, retry])
  const patients = view?.session.patients ?? [],
    patient = view?.patient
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
                La próxima vez que entres vas a necesitar tu email y contraseña.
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
        <form hidden id="care-logout" action="/logout" method="post" onSubmit={() => setView(null)}>
          <input type="hidden" name="care" value="1" />
        </form>
      </header>
      <main className="care-content" id="care-content" aria-busy={!view && !error}>
        {!view && !error && (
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
          <>
            {patients.length > 0 ? (
              <>
                <nav className="care-selector" aria-label="Elegir paciente">
                  {patients.map((p, index) => (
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
                {patient ? (
                  <>
                    <a className="care-back" href="/cuidado">
                      ← Volver a mis pacientes
                    </a>
                    <section className="care-card care-detail" aria-label="Identidad del paciente">
                      <p className="care-label">Tu acceso</p>
                      <h2>{patient.name}</h2>
                      <dl>
                        {patient.birthDate && (
                          <div>
                            <dt>Nacimiento</dt>
                            <dd>{patient.birthDate.split("-").reverse().join("/")}</dd>
                          </div>
                        )}
                        <div>
                          <dt>Hospital</dt>
                          <dd>{patient.hospitalName}</dd>
                        </div>
                        <div>
                          <dt>Tu vínculo</dt>
                          <dd>
                            {patient.role === "patient"
                              ? "Mi cuidado · paciente"
                              : "Cuido a… · persona cuidadora"}
                          </dd>
                        </div>
                      </dl>
                      <p className="care-alert care-enabled">
                        ✓ Tu acceso de cuidado está habilitado.
                      </p>
                      <p className="care-note">
                        Este espacio muestra los datos de identificación de tu acceso. Para revisar
                        tus vínculos, contactá a administración.
                      </p>
                    </section>
                  </>
                ) : (
                  <>
                    <h2 className="care-label">Mis pacientes</h2>
                    <div className="care-list">
                      {patients.map((p, index) => (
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
          </>
        )}
      </main>
      <nav className="care-nav" aria-label="Navegación de cuidado">
        <a href="/cuidado" aria-current={!circleId ? "page" : undefined}>
          <House aria-hidden="true" />
          Mi cuidado
        </a>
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
      </nav>
    </div>
  )
}
