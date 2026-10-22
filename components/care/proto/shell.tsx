"use client"
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { Check, CircleAlert, Info, X } from "lucide-react"
import { css } from "./css"

/* ── Pantalla (.sc.on) ── */
export function Screen({ id, style, children }: { id: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className="sc on" id={`sc-${id}`} style={style}>
      {children}
    </div>
  )
}

/* ── Encabezado de la pantalla (rework L6): la marca y las personas están en el marco. ── */
export function Topbar({ title, sub, titleId, subId, aside }: { title: ReactNode; sub?: ReactNode; titleId?: string; subId?: string; aside?: ReactNode }) {
  return (
    <header className="care-heading flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h1 className="cuidado-title text-[1.75rem] leading-tight lg:text-[2rem]" id={titleId}>
          {title}
        </h1>
        {sub !== undefined && sub !== null && sub !== "" && (
          <p className="text-care-muted" id={subId}>
            {sub}
          </p>
        )}
      </div>
      {aside}
    </header>
  )
}

/* ── Avisos breves: hecho, información y error. El error no se cierra solo y dice qué hacer. ── */
export type ToastTone = "ok" | "info" | "error"
type ToastItem = { id: number; text: string; tone: ToastTone }
const ToastContext = createContext<(message: string, tone?: ToastTone) => void>(() => {})
export const useToast = () => useContext(ToastContext)
const TONE: Record<ToastTone, { Icon: typeof Check; dot: string; label: string }> = {
  ok: { Icon: Check, dot: "bg-[#3d9a63]", label: "Hecho" },
  info: { Icon: Info, dot: "bg-[#7b6fd4]", label: "Información" },
  error: { Icon: CircleAlert, dot: "bg-[#c94a5e]", label: "Error" },
}
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const next = useRef(0)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const close = useCallback((id: number) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setItems((list) => list.filter((t) => t.id !== id))
  }, [])
  const show = useCallback(
    (text: string, tone: ToastTone = "ok") => {
      const id = ++next.current
      setItems((list) => [...list.filter((t) => t.text !== text), { id, text, tone }].slice(-3))
      if (tone !== "error") timers.current.set(id, setTimeout(() => close(id), 4000))
    },
    [close],
  )
  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((t) => clearTimeout(t))
  }, [])
  const render = (t: ToastItem) => {
    const { Icon, dot, label } = TONE[t.tone]
    return (
      <div key={t.id} className="pointer-events-auto flex min-h-12 items-center gap-3 rounded-2xl bg-care-ink py-2 pl-4 pr-2 text-white shadow-[0_8px_24px_rgba(0,0,0,.25)]">
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${dot}`} aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>
        <p className="min-w-0 flex-1 text-[0.9375rem]">
          <span className="sr-only">{label}: </span>
          {t.text}
        </p>
        <button type="button" onClick={() => close(t.id)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/80 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
          <X className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Cerrar aviso</span>
        </button>
      </div>
    )
  }
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="cuidado-font pointer-events-none fixed inset-x-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-[440px] space-y-2 lg:bottom-8 lg:left-[calc(264px+1rem)]">
        <div role="status" aria-live="polite" className="space-y-2">
          {items.filter((t) => t.tone !== "error").map(render)}
        </div>
        <div role="alert" aria-live="assertive" className="space-y-2">
          {items.filter((t) => t.tone === "error").map(render)}
        </div>
      </div>
    </ToastContext.Provider>
  )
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
