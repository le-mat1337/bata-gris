/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { css, famColor } from "./css"
import { initial, type CarePerson } from "./people"

/* ── Pantalla (.sc.on) ── */
export function Screen({ id, style, children }: { id: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className="sc on" id={`sc-${id}`} style={style}>
      {children}
    </div>
  )
}

/* ── Topbar (.topbar / .t-logo / .t-title / .t-sub) ── */
export function Topbar({
  logo = "bata gris",
  title,
  sub,
  titleId,
  subId,
  titleStyle,
  aside,
}: {
  logo?: string
  title: ReactNode
  sub?: ReactNode
  titleId?: string
  subId?: string
  titleStyle?: CSSProperties
  aside?: ReactNode
}) {
  return (
    <header className="topbar">
      <div>
        <div className="t-logo">{logo}</div>
        <h1 className="t-title" id={titleId} style={titleStyle}>
          {title}
        </h1>
        {sub !== undefined && (
          <div className="t-sub" id={subId}>
            {sub}
          </div>
        )}
      </div>
      {aside}
    </header>
  )
}

/* ── Toast (mostrarToast, cuidador.html 3631) ── */
const ToastContext = createContext<(message: string) => void>(() => {})
export const useToast = () => useContext(ToastContext)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("")
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((text: string) => {
    setMessage(text)
    setVisible(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), 2200)
  }, [])
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        id="bg-toast"
        role="status"
        aria-live="polite"
        style={{
          ...css(
            "position:fixed;left:50%;bottom:90px;background:#211a2e;color:#fff;padding:12px 22px;border-radius:30px;font-family:inherit;font-size:0.875rem;font-weight:500;box-shadow:0 8px 24px rgba(0,0,0,.25);z-index:9999;transition:opacity .25s ease, transform .25s ease;pointer-events:none;display:flex;align-items:center;gap:8px",
          ),
          opacity: visible ? 1 : 0,
          transform: visible ? "translateX(-50%) translateY(0)" : "translateX(-50%) translateY(20px)",
        }}
      >
        {message && (
          <>
            <span style={css("color:#8dc84a;font-size:1.0625rem")} aria-hidden="true">
              ✓
            </span>
            <span>{message}</span>
          </>
        )}
      </div>
    </ToastContext.Provider>
  )
}

/* ── Pastillas flotantes «← pantalla anterior» y «🚪 salir» (cuidador.html 438–439) ── */
export function FloatingPills({
  back = true,
  work,
  logoutForm,
  logoutText = "La próxima vez que entres acá vas a tener que ingresar de nuevo con tu mail y contraseña. Se desactivan los avisos de esta cuenta en este navegador.",
}: {
  back?: boolean
  work?: string | null
  logoutForm: string
  logoutText?: string
}) {
  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <button
            type="button"
            id="btn-cerrar-sesion-global"
            style={css(
              "position:absolute;top:14px;right:16px;z-index:200;font-size:0.75rem;font-weight:500;color:var(--rose-t);cursor:pointer;background:rgba(255,255,255,.92);border:1px solid rgba(196,83,126,.25);border-radius:20px;padding:5px 11px;backdrop-filter:blur(6px);box-shadow:0 2px 10px rgba(33,26,46,.08)",
            )}
          >
            🚪 salir
          </button>
        </AlertDialogTrigger>
        <AlertDialogContent className="care-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Vas a cerrar sesión</AlertDialogTitle>
            <AlertDialogDescription>{logoutText}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction asChild>
              <button type="submit" form={logoutForm}>
                Confirmar
              </button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {back && (
        <button
          type="button"
          id="btn-atras-global"
          title="Volver a la pantalla anterior"
          onClick={() => (window.history.length > 1 ? window.history.back() : window.location.assign("/cuidado"))}
          style={css(
            "position:absolute;top:14px;right:78px;z-index:200;font-size:0.75rem;font-weight:500;color:rgba(20,15,35,.65);cursor:pointer;background:rgba(255,255,255,.92);border:1px solid rgba(20,15,35,.12);border-radius:20px;padding:5px 11px;backdrop-filter:blur(6px);box-shadow:0 2px 10px rgba(33,26,46,.08)",
          )}
        >
          ← pantalla anterior
        </button>
      )}
      {work && (
        <a
          href={work}
          style={css(
            `position:absolute;top:44px;right:16px;z-index:200;font-size:0.75rem;font-weight:500;color:rgba(20,15,35,.65);background:rgba(255,255,255,.92);border:1px solid rgba(20,15,35,.12);border-radius:20px;padding:5px 11px;text-decoration:none`,
          )}
        >
          💼 ir al trabajo
        </a>
      )}
    </>
  )
}

/* ── Barra de navegación (.bnav, versión final con círculos: renderBnavCirculos 8165) ── */
export function Bnav({
  active,
  yo,
  familiares,
  current,
  hrefFor,
}: {
  active: "inicio" | "paravos" | "red" | null
  yo: CarePerson | null
  familiares: CarePerson[]
  current: string | "yo" | null
  hrefFor: (circle: string | "yo") => string
}) {
  const remember = (name: string) => {
    try {
      sessionStorage.setItem("bg-viendo", name)
    } catch {}
  }
  return (
    <nav className="bnav" aria-label="Navegación principal">
      <a className={`ni${active === "inicio" ? " on" : ""}`} href="/cuidado" aria-current={active === "inicio" ? "page" : undefined}>
        <span className="ni-ico" aria-hidden="true">
          🏠
        </span>
        inicio
      </a>
      <div className="bnav-circulos" aria-label="Cambiar de persona">
        <a
          className={`bnav-circulo${current === "yo" ? " on" : ""}`}
          style={css("background:#EFEBF7;color:#211a2e")}
          href={hrefFor("yo")}
          title="Yo"
          aria-label={yo ? `Yo: ${yo.name}, ${yo.hospitalName}` : "Yo"}
          aria-current={current === "yo" ? "page" : undefined}
          onClick={() => remember("vos")}
        >
          Yo
        </a>
        {familiares.map((p) => {
          const c = famColor(p.colorIndex ?? 0)
          return (
            <a
              key={p.circleId}
              className={`bnav-circulo${current === p.circleId ? " on" : ""}`}
              style={{ background: c.bg, color: c.bottom }}
              href={hrefFor(p.circleId)}
              title={p.homonym ? `${p.name} · ${p.hospitalName}` : p.name}
              aria-label={`${p.name}, ${p.hospitalName}`}
              aria-current={current === p.circleId ? "page" : undefined}
              onClick={() => remember(p.homonym ? `${p.name} (${p.hospitalName})` : p.name)}
            >
              {initial(p.name)}
            </a>
          )
        })}
        <a
          className="bnav-circulo"
          style={css("background:rgba(20,15,35,.05);border:2px dashed rgba(20,15,35,.25);color:var(--muted)")}
          href="/cuidado/agregar"
          title="Agregar familiar"
          aria-label="Agregar familiar"
        >
          +
        </a>
      </div>
      <div className="bnav-resumen-wrap" />
      <a className={`ni${active === "paravos" ? " on" : ""}`} href="/cuidado/para-vos" aria-current={active === "paravos" ? "page" : undefined}>
        <span className="ni-ico" aria-hidden="true">
          ✨
        </span>
        para vos
      </a>
      <a className={`ni${active === "red" ? " on" : ""}`} href="/cuidado/red" aria-current={active === "red" ? "page" : undefined}>
        <span className="ni-ico" aria-hidden="true">
          🤝
        </span>
        red
      </a>
    </nav>
  )
}

// Toast «Viendo a X» tras cambiar de persona con navegación completa (famSetActivoSinNavegar 10450).
export function useViendoToast() {
  const toast = useToast()
  useEffect(() => {
    try {
      const name = sessionStorage.getItem("bg-viendo")
      if (name) {
        sessionStorage.removeItem("bg-viendo")
        toast(`Viendo a ${name}`)
      }
    } catch {}
  }, [toast])
}

/* ── Acordeón de Inicio (.gap.acc, accToggle 3733) ── */
export function Acc({
  id,
  label,
  familiar = true,
  labelId,
  add,
  open,
  onToggle,
  children,
}: {
  id: string
  label: ReactNode
  familiar?: boolean
  labelId?: string
  add?: ReactNode
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className={`gap acc${open ? " open" : ""}`} id={id}>
      <div className="acc-head">
        <button
          type="button"
          className={`slabel${familiar ? " slabel-familiar" : ""}`}
          id={labelId}
          style={css("margin-bottom:0;background:none;border:none;padding:0;cursor:pointer;text-align:left;flex:1")}
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={onToggle}
        >
          {label}
        </button>
        <div style={css("display:flex;align-items:center;gap:8px")}>
          {add}
          <span className="acc-chev" aria-hidden="true" onClick={onToggle}>
            ▾
          </span>
        </div>
      </div>
      <div className="acc-body" id={`${id}-body`}>
        {children}
      </div>
    </div>
  )
}

// Estado de acordeones abiertos, recordado por pantalla (no es dato de salud).
export function useAccState(key: string) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`bg-acc-${key}`)
      // sessionStorage solo existe en el cliente; se restaura al montar.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setOpen(JSON.parse(raw))
    } catch {}
  }, [key])
  const toggle = useCallback(
    (id: string, value?: boolean) =>
      setOpen((o) => {
        const next = { ...o, [id]: value ?? !o[id] }
        try {
          sessionStorage.setItem(`bg-acc-${key}`, JSON.stringify(next))
        } catch {}
        return next
      }),
    [key],
  )
  return [open, toggle] as const
}
