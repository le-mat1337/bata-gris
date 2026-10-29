"use client"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import * as Dialog from "@radix-ui/react-dialog"
import { ArrowRight, Bell, Check, ClipboardList, ClipboardPaste, Cloud, HeartPulse, Hourglass, LogOut, Send, Sparkles, Stethoscope, X, type LucideIcon } from "lucide-react"
import { requestCareAccess } from "@/app/(auth)/login/cuidado/actions"
import { AccessCard, AccessHead, AccessNotice, CloseButton, Mascota } from "../frame/pieces"

// Presentación y páginas comerciales del cuidado (mockup 15). El contenido de ejemplo (textos,
// planes, precios y cita) se conserva tal cual; cambian la forma, los controles y las ayudas.
const TOKEN = /^[A-Za-z0-9_-]{43}$/
const KEY = "bg-codigo-invitacion"

export function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div className="care-root">
      <main id="care-content">{children}</main>
    </div>
  )
}

function CareDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // Se abren sin disparador propio: al cerrar, el foco vuelve al botón que los abrió.
  const [returnTo] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)))
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#2a214866]" />
        <Dialog.Content
          className="cuidado-dialog fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            if (!returnTo?.isConnected) return
            e.preventDefault()
            returnTo.focus()
          }}
        >
          <div className="flex items-start gap-3">
            <Dialog.Title className="min-w-0 flex-1 text-[1.375rem]">{title}</Dialog.Title>
            <Dialog.Close className="cuidado-btn-ghost -mr-2 -mt-2 h-11 w-11 justify-center p-0 text-care-muted">
              <CloseButton />
            </Dialog.Close>
          </div>
          <div className="mt-3 space-y-4">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/* Solicitar demo (pedirAccesoAbrir 467): guarda solo el mail para que administración decida. */
export function DemoModal({ onClose }: { onClose: () => void }) {
  const [mail, setMail] = useState("")
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  if (done)
    return (
      <CareDialog title="¡Listo!" onClose={onClose}>
        <p className="text-care-muted" role="status">
          Guardamos tu mail. Te vamos a escribir apenas tengamos un lugar disponible.
        </p>
        <button type="button" className="cuidado-btn w-full" onClick={onClose}>
          Cerrar
        </button>
      </CareDialog>
    )
  return (
    <CareDialog title="Solicitar demo de Bata Gris" onClose={onClose}>
      <p className="text-care-muted">Dejanos tu mail — te vamos a escribir con tu código de invitación en cuanto podamos.</p>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setMsg({ text: "Enviando…", error: false })
          const r = await requestCareAccess(mail)
          setBusy(false)
          if (r.ok) setDone(true)
          else setMsg({ text: r.message, error: true })
        }}
      >
        <div>
          <label className="cuidado-label" htmlFor="demo-mail">
            Tu email
          </label>
          <input id="demo-mail" type="email" className="cuidado-field" placeholder="tu@mail.com" autoComplete="email" value={mail} onChange={(e) => setMail(e.target.value)} aria-invalid={msg?.error || undefined} aria-describedby="demo-estado" />
          <p id="demo-estado" role={msg?.error ? "alert" : "status"} className={`mt-1.5 min-h-5 text-[0.9375rem] ${msg?.error ? "text-care-danger-ink" : "text-care-muted"}`}>
            {msg?.text}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="submit" className="cuidado-btn w-full" disabled={busy}>
            <Send className="h-5 w-5" aria-hidden="true" />
            Solicitar demo
          </button>
          <button type="button" className="cuidado-btn-outline w-full" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </form>
    </CareDialog>
  )
}

/* Código de invitación (landingVerificarCodigo 514): campo visible, «Pegar» y el enlace completo también sirve. */
export function CodeModal({ onClose, then = "conoce" }: { onClose: () => void; then?: "conoce" | "invitacion" }) {
  const [code, setCode] = useState("")
  const [msg, setMsg] = useState("")
  const [demo, setDemo] = useState(false)
  if (demo) return <DemoModal onClose={onClose} />
  const clean = (value: string) => value.trim().match(/\/invite\/care\/([A-Za-z0-9_-]{43})/)?.[1] ?? value.trim()
  function enter() {
    const c = clean(code)
    if (!c) return setMsg("Ingresá tu código.")
    if (!TOKEN.test(c)) return setMsg("Ese código no es válido. Usá el código o el enlace de tu invitación.")
    try {
      sessionStorage.setItem(KEY, c)
    } catch {}
    window.location.assign(then === "conoce" ? "/login/cuidado/conoce" : `/invite/care/${c}`)
  }
  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      setCode(text.trim())
      setMsg("")
    } catch {
      setMsg("No pudimos leer lo copiado. Pegalo en el campo con el teclado.")
      document.getElementById("codigo")?.focus()
    }
  }
  return (
    <CareDialog title="Código de invitación" onClose={onClose}>
      <p className="text-care-muted">Bata Gris está en etapa de prueba cerrada. Necesitás un código para entrar.</p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          enter()
        }}
      >
        <div>
          <label className="cuidado-label" htmlFor="codigo">
            Código de invitación
          </label>
          <div className="flex gap-2">
            <input id="codigo" className="cuidado-field min-w-0 flex-1" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={msg ? true : undefined} aria-describedby="codigo-ayuda codigo-error" />
            <button type="button" className="cuidado-btn-outline shrink-0 px-4" onClick={() => void paste()}>
              <ClipboardPaste className="h-5 w-5" aria-hidden="true" />
              Pegar
            </button>
          </div>
          <p id="codigo-ayuda" className="cuidado-hint mt-1.5">
            Está en el mail de tu invitación. También podés pegar el enlace completo.
          </p>
          <p id="codigo-error" role="alert" className="mt-1 min-h-5 text-[0.9375rem] text-care-danger-ink">
            {msg}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="submit" className="cuidado-btn w-full">
            Entrar
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" className="cuidado-btn-outline w-full" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="cuidado-link mx-auto mt-1 inline-flex min-h-11 items-center text-[0.9375rem]" onClick={() => setDemo(true)}>
            ¿No tenés código? Solicitar demo
          </button>
        </div>
      </form>
    </CareDialog>
  )
}
const fromSession = () => {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}
const toInvite = (fallback: () => void) => {
  const c = fromSession()
  if (c && TOKEN.test(c)) window.location.assign(`/invite/care/${c}`)
  else fallback()
}

/* sc-landing (444–460): dos columnas en escritorio, mismos textos y botones. */
export function Landing() {
  const [modal, setModal] = useState<"code" | "demo" | null>(null)
  return (
    <PublicFrame>
      <div className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_30%_20%,rgba(123,111,212,.16),transparent_60%)] px-4 pb-8 pt-[max(2rem,env(safe-area-inset-top))] lg:grid lg:place-items-center">
        <div className="mx-auto grid max-w-[1040px] items-center gap-6 lg:grid-cols-2 lg:gap-16">
          <Mascota className="mx-auto h-56 w-auto lg:h-[26rem]" alt="Mascota de Bata Gris: una pequeña médica con guardapolvo" />
          <div className="space-y-4 text-center lg:text-left">
            <p className="cuidado-brand">Bata Gris</p>
            <h1 className="cuidado-title text-[2.25rem] leading-[1.1] lg:text-[3rem]">
              La app que cuida <span className="bg-[linear-gradient(135deg,#a3355e,#5446b5)] bg-clip-text text-transparent">al que cuida</span>
            </h1>
            <p className="text-[1.125rem] font-medium">Cuidar también merece cuidado.</p>
            <p className="text-care-muted">En un mundo que exige tanto, nosotros te acompañamos en cada paso de tu día.</p>
            <div className="mx-auto flex flex-col gap-2 pt-2 sm:max-w-[360px] lg:mx-0">
              <button type="button" className="cuidado-btn w-full" onClick={() => setModal("code")}>
                Conocé Bata Gris
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">
                Ya tengo cuenta · ingresar
              </Link>
            </div>
            <p className="text-[0.9375rem]">
              <button type="button" className="cuidado-link inline-flex min-h-11 items-center" onClick={() => setModal("demo")}>
                ¿No tenés código? Solicitar demo
              </button>
            </p>
            <p className="text-[0.9375rem] text-care-subtle">Sin tarjeta · cancelás cuando querés</p>
          </div>
        </div>
      </div>
      {modal === "code" && <CodeModal onClose={() => setModal(null)} />}
      {modal === "demo" && <DemoModal onClose={() => setModal(null)} />}
    </PublicFrame>
  )
}

const BENEFITS: [LucideIcon, string, string, string][] = [
  [ClipboardList, "bg-care-rose-soft text-care-rose-ink", "Checklist unificado del familiar", "Indicaciones médicas, estudios, trámites y síntomas a vigilar — todo en un solo lugar, con adherencia calculada."],
  [Stethoscope, "bg-care-purple-soft text-care-purple-ink", "Resumen automático al médico", "Mandá el historial semanal o mensual por WhatsApp, o descargalo como PDF. Sin tener que recordar nada."],
  [HeartPulse, "bg-care-green-soft text-care-green-ink", "Tu bienestar, también", "Check-in diario de cómo estás vos. Alertas tempranas de burnout. Porque sin vos bien, nada funciona."],
  [Bell, "bg-care-amber-soft text-care-amber-ink", "Recordatorios de trámites y estudios", "La app te avisa cuando se acerca el vencimiento de un trámite o un estudio pendiente. Por WhatsApp o mail."],
  [Cloud, "bg-care-teal-soft text-care-teal-ink", "Todo en la nube, en cualquier celular", "Tus datos guardados y sincronizados. Si cambiás de celular o abrís desde otra pantalla, todo sigue ahí."],
]
/* sc-landing2 (643–696). */
export function Landing2() {
  const [modal, setModal] = useState(false)
  return (
    <PublicFrame>
      <AccessCard back={{ href: "/login/cuidado" }} wide>
        <AccessHead mascot title="Entendemos." sub="Sabemos lo que es llegar a casa después de un día entero cuidando a otro, y no tener energía ni para preguntarte cómo estás vos." />
        <section aria-labelledby="hace" className="space-y-3">
          <h2 id="hace" className="cuidado-brand text-center">
            Lo que Bata Gris hace por vos
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {BENEFITS.map(([Icon, tone, t, d]) => (
              <li key={t} className="cuidado-card flex gap-4 p-4">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${tone}`} aria-hidden="true">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-medium">{t}</h3>
                  <p className="text-[0.9375rem] text-care-muted">{d}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <figure className="rounded-2xl border-l-4 border-care-rose bg-care-surface p-5">
          <blockquote className="text-[1.0625rem] italic">«Sabemos que hay algo que necesitás. Yo estuve en tu lugar y sé que a veces es caótico todo.»</blockquote>
          <figcaption className="mt-2 text-[0.9375rem] text-care-muted">BAC Credomatic · 2026</figcaption>
        </figure>
        <div className="flex justify-center">
          <button type="button" className="cuidado-btn w-full sm:w-auto" onClick={() => toInvite(() => setModal(true))}>
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            Iniciar prueba gratis · 1 semana
          </button>
        </div>
      </AccessCard>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

const PLANES = [
  { name: "Free", price: "$0", per: "por mes", desc: "Para arrancar y organizar lo básico de una persona que cuidás.", yes: ["1 familiar", "Turnos médicos y gastos", "1 resumen al mes para el médico"], no: ["Sin funciones de IA"], cta: "Elegir Free", primary: false },
  { name: "Plan $12", price: "$12", per: "por mes", desc: "Para cuando cuidás a más de una persona y querés compartir con otro familiar.", yes: ["Hasta 2 familiares", "Compartir con 1 familiar más", "Todo lo del plan Free"], no: ["Sin funciones de IA"], cta: "Elegir Plan $12", primary: false },
  { name: "Plan $20 · Completo", price: "$20", per: "por mes · interfamiliar + IA", desc: "Todo desbloqueado: familiares ilimitados y las funciones de inteligencia artificial.", yes: ["Familiares ilimitados", "Compartir con más de un familiar", "Chat de carga con IA", "Agente de bienestar diario", "Lectura automática de comprobantes", "Resumen semanal con IA para el médico"], no: [], cta: "Elegir Plan $20", primary: true },
]
/* sc-planes (699–748). Los planes se muestran; el acceso sigue siendo por invitación. */
export function Planes() {
  const [modal, setModal] = useState(false)
  const elegir = () => toInvite(() => setModal(true))
  return (
    <PublicFrame>
      <AccessCard back={{ href: "/login/cuidado" }} wide>
        <AccessHead mascot title="Elegí tu plan" sub="Cambiás cuando quieras. Sin compromisos largos." />
        <ul className="grid gap-4 lg:grid-cols-3">
          {PLANES.map((p) => (
            <li key={p.name} className={`cuidado-card flex flex-col gap-4 p-5 ${p.primary ? "border-2 border-care-rose" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-[1.25rem] font-medium">{p.name}</h2>
                {p.primary && <span className="cuidado-tag bg-care-rose-soft text-care-rose-ink">Recomendado</span>}
              </div>
              <p>
                <span className="cuidado-title text-[2rem]">{p.price}</span> <span className="text-care-muted">{p.per}</span>
              </p>
              <p className="text-[0.9375rem] text-care-muted">{p.desc}</p>
              <ul className="space-y-1.5 text-[0.9375rem]">
                {p.yes.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-care-green-ink" aria-hidden="true" />
                    {f}
                  </li>
                ))}
                {p.no.map((f) => (
                  <li key={f} className="flex gap-2 text-care-muted">
                    <X className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-2">
                <button type="button" className={`${p.primary ? "cuidado-btn" : "cuidado-btn-outline"} w-full`} onClick={elegir}>
                  {p.primary && <Sparkles className="h-5 w-5" aria-hidden="true" />}
                  {p.cta}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-center">
          <button type="button" className="cuidado-link inline-flex min-h-11 items-center" onClick={() => setModal(true)}>
            ¿Tenés un código de acceso?
          </button>
        </p>
      </AccessCard>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

/* sc-bloqueado (630–640). */
export function PruebaVencida() {
  const [modal, setModal] = useState(false)
  return (
    <PublicFrame>
      <AccessCard>
        <AccessNotice
          icon={<Hourglass className="h-8 w-8" />}
          tone="amber"
          title="Tu semana de prueba gratis terminó"
          actions={
            <>
              <button type="button" className="cuidado-btn w-full" onClick={() => setModal(true)}>
                Quiero activar mi plan
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">
                <LogOut className="h-5 w-5" aria-hidden="true" />
                Cerrar sesión
              </Link>
            </>
          }
        >
          <p className="text-care-muted">Esperamos que Bata Gris te haya servido. Para seguir usándola, con todo tu historial guardado tal cual lo dejaste, activá tu plan.</p>
        </AccessNotice>
      </AccessCard>
      {modal && <DemoModal onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

/* «¿Todavía no tenés cuenta? Creala» del ingreso: abre el código de invitación. */
export function CreateAccountToggle() {
  const [modal, setModal] = useState(false)
  return (
    <>
      <p className="text-center text-[0.9375rem]">
        ¿Todavía no tenés cuenta?{" "}
        <button type="button" className="cuidado-link inline-flex min-h-11 items-center" onClick={() => setModal(true)}>
          Creala
        </button>
      </p>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </>
  )
}
