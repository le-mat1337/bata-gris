"use client"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import * as Dialog from "@radix-ui/react-dialog"
import { ArrowRight, Bell, Check, ClipboardList, ClipboardPaste, Cloud, HeartPulse, Hourglass, LogOut, Send, Sparkles, Stethoscope, X, type LucideIcon } from "lucide-react"
import { useTranslations } from "next-intl"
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
  const t = useTranslations("careAccess.demo")
  const [mail, setMail] = useState("")
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  if (done)
    return (
      <CareDialog title={t("done")} onClose={onClose}>
        <p className="text-care-muted" role="status">
          {t("doneBody")}
        </p>
        <button type="button" className="cuidado-btn w-full" onClick={onClose}>
          {t("close")}
        </button>
      </CareDialog>
    )
  return (
    <CareDialog title={t("title")} onClose={onClose}>
      <p className="text-care-muted">{t("intro")}</p>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setMsg({ text: t("sending"), error: false })
          const r = await requestCareAccess(mail)
          setBusy(false)
          if (r.ok) setDone(true)
          else setMsg({ text: r.message, error: true })
        }}
      >
        <div>
          <label className="cuidado-label" htmlFor="demo-mail">
            {t("email")}
          </label>
          <input id="demo-mail" type="email" className="cuidado-field" placeholder={t("emailPlaceholder")} autoComplete="email" value={mail} onChange={(e) => setMail(e.target.value)} aria-invalid={msg?.error || undefined} aria-describedby="demo-estado" />
          <p id="demo-estado" role={msg?.error ? "alert" : "status"} className={`mt-1.5 min-h-5 text-[0.9375rem] ${msg?.error ? "text-care-danger-ink" : "text-care-muted"}`}>
            {msg?.text}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="submit" className="cuidado-btn w-full" disabled={busy}>
            <Send className="h-5 w-5" aria-hidden="true" />
            {t("submit")}
          </button>
          <button type="button" className="cuidado-btn-outline w-full" onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </form>
    </CareDialog>
  )
}

/* Código de invitación (landingVerificarCodigo 514): campo visible, «Pegar» y el enlace completo también sirve. */
export function CodeModal({ onClose, then = "conoce" }: { onClose: () => void; then?: "conoce" | "invitacion" }) {
  const t = useTranslations("careAccess.code")
  const [code, setCode] = useState("")
  const [msg, setMsg] = useState("")
  const [demo, setDemo] = useState(false)
  if (demo) return <DemoModal onClose={onClose} />
  const clean = (value: string) => value.trim().match(/\/invite\/care\/([A-Za-z0-9_-]{43})/)?.[1] ?? value.trim()
  function enter() {
    const c = clean(code)
    if (!c) return setMsg(t("empty"))
    if (!TOKEN.test(c)) return setMsg(t("invalid"))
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
      setMsg(t("pasteError"))
      document.getElementById("codigo")?.focus()
    }
  }
  return (
    <CareDialog title={t("title")} onClose={onClose}>
      <p className="text-care-muted">{t("intro")}</p>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          enter()
        }}
      >
        <div>
          <label className="cuidado-label" htmlFor="codigo">
            {t("label")}
          </label>
          <div className="flex gap-2">
            <input id="codigo" className="cuidado-field min-w-0 flex-1" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={msg ? true : undefined} aria-describedby="codigo-ayuda codigo-error" />
            <button type="button" className="cuidado-btn-outline shrink-0 px-4" onClick={() => void paste()}>
              <ClipboardPaste className="h-5 w-5" aria-hidden="true" />
              {t("paste")}
            </button>
          </div>
          <p id="codigo-ayuda" className="cuidado-hint mt-1.5">
            {t("help")}
          </p>
          <p id="codigo-error" role="alert" className="mt-1 min-h-5 text-[0.9375rem] text-care-danger-ink">
            {msg}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button type="submit" className="cuidado-btn w-full">
            {t("enter")}
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" className="cuidado-btn-outline w-full" onClick={onClose}>
            {t("cancel")}
          </button>
          <button type="button" className="cuidado-link mx-auto mt-1 inline-flex min-h-11 items-center text-[0.9375rem]" onClick={() => setDemo(true)}>
            {t("noCode")}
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
  const t = useTranslations("careAccess.landing")
  const [modal, setModal] = useState<"code" | "demo" | null>(null)
  return (
    <PublicFrame>
      <div className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_30%_20%,rgba(123,111,212,.16),transparent_60%)] px-4 pb-8 pt-[max(2rem,env(safe-area-inset-top))] lg:grid lg:place-items-center">
        <div className="mx-auto grid max-w-[1040px] items-center gap-6 lg:grid-cols-2 lg:gap-16">
          <Mascota className="mx-auto h-56 w-auto lg:h-[26rem]" alt={t("mascotAlt")} />
          <div className="space-y-4 text-center lg:text-left">
            <p className="cuidado-brand">Bata Gris</p>
            <h1 className="cuidado-title text-[2.25rem] leading-[1.1] lg:text-[3rem]">
              {t.rich("title", { accent: (c) => <span className="bg-[linear-gradient(135deg,#a3355e,#5446b5)] bg-clip-text text-transparent">{c}</span> })}
            </h1>
            <p className="text-[1.125rem] font-medium">{t("tagline")}</p>
            <p className="text-care-muted">{t("intro")}</p>
            <div className="mx-auto flex flex-col gap-2 pt-2 sm:max-w-[360px] lg:mx-0">
              <button type="button" className="cuidado-btn w-full" onClick={() => setModal("code")}>
                {t("know")}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">
                {t("haveAccount")}
              </Link>
            </div>
            <p className="text-[0.9375rem]">
              <button type="button" className="cuidado-link inline-flex min-h-11 items-center" onClick={() => setModal("demo")}>
                {t("noCode")}
              </button>
            </p>
            <p className="text-[0.9375rem] text-care-subtle">{t("noCard")}</p>
          </div>
        </div>
      </div>
      {modal === "code" && <CodeModal onClose={() => setModal(null)} />}
      {modal === "demo" && <DemoModal onClose={() => setModal(null)} />}
    </PublicFrame>
  )
}

// Textos en messages/*/careAccess.json (`know.<clave>Title` y `know.<clave>Body`).
const BENEFITS: [LucideIcon, string, "checklist" | "summary" | "wellbeing" | "reminders" | "cloud"][] = [
  [ClipboardList, "bg-care-rose-soft text-care-rose-ink", "checklist"],
  [Stethoscope, "bg-care-purple-soft text-care-purple-ink", "summary"],
  [HeartPulse, "bg-care-green-soft text-care-green-ink", "wellbeing"],
  [Bell, "bg-care-amber-soft text-care-amber-ink", "reminders"],
  [Cloud, "bg-care-teal-soft text-care-teal-ink", "cloud"],
]
/* sc-landing2 (643–696). */
export function Landing2() {
  const t = useTranslations("careAccess.know")
  const [modal, setModal] = useState(false)
  return (
    <PublicFrame>
      <AccessCard back={{ href: "/login/cuidado" }} wide>
        <AccessHead mascot title={t("title")} sub={t("sub")} />
        <section aria-labelledby="hace" className="space-y-3">
          <h2 id="hace" className="cuidado-brand text-center">
            {t("heading")}
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {BENEFITS.map(([Icon, tone, key]) => (
              <li key={key} className="cuidado-card flex gap-4 p-4">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${tone}`} aria-hidden="true">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-medium">{t(`${key}Title`)}</h3>
                  <p className="text-[0.9375rem] text-care-muted">{t(`${key}Body`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <figure className="rounded-2xl border-l-4 border-care-rose bg-care-surface p-5">
          <blockquote className="text-[1.0625rem] italic">{t("quote")}</blockquote>
          <figcaption className="mt-2 text-[0.9375rem] text-care-muted">{t("quoteSource")}</figcaption>
        </figure>
        <div className="flex justify-center">
          <button type="button" className="cuidado-btn w-full sm:w-auto" onClick={() => toInvite(() => setModal(true))}>
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            {t("trial")}
          </button>
        </div>
      </AccessCard>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

// Textos en messages/*/careAccess.json (`plans.<plan>Name`, `…Desc`, `…Cta` y una clave por característica).
type PlanKey = "plans.freeOne" | "plans.freeTwo" | "plans.freeThree" | "plans.midOne" | "plans.midTwo" | "plans.midThree" | "plans.fullOne" | "plans.fullTwo" | "plans.fullThree" | "plans.fullFour" | "plans.fullFive" | "plans.fullSix" | "plans.noAi"
const PLANES: { id: "free" | "mid" | "full"; price: string; per: "plans.perMonth" | "plans.fullPer"; yes: PlanKey[]; no: PlanKey[]; primary: boolean }[] = [
  { id: "free", price: "$0", per: "plans.perMonth", yes: ["plans.freeOne", "plans.freeTwo", "plans.freeThree"], no: ["plans.noAi"], primary: false },
  { id: "mid", price: "$12", per: "plans.perMonth", yes: ["plans.midOne", "plans.midTwo", "plans.midThree"], no: ["plans.noAi"], primary: false },
  { id: "full", price: "$20", per: "plans.fullPer", yes: ["plans.fullOne", "plans.fullTwo", "plans.fullThree", "plans.fullFour", "plans.fullFive", "plans.fullSix"], no: [], primary: true },
]
/* sc-planes (699–748). Los planes se muestran; el acceso sigue siendo por invitación. */
export function Planes() {
  const t = useTranslations("careAccess")
  const [modal, setModal] = useState(false)
  const elegir = () => toInvite(() => setModal(true))
  return (
    <PublicFrame>
      <AccessCard back={{ href: "/login/cuidado" }} wide>
        <AccessHead mascot title={t("plans.title")} sub={t("plans.sub")} />
        <ul className="grid gap-4 lg:grid-cols-3">
          {PLANES.map((p) => (
            <li key={p.id} className={`cuidado-card flex flex-col gap-4 p-5 ${p.primary ? "border-2 border-care-rose" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-[1.25rem] font-medium">{t(`plans.${p.id}Name`)}</h2>
                {p.primary && <span className="cuidado-tag bg-care-rose-soft text-care-rose-ink">{t("plans.recommended")}</span>}
              </div>
              <p>
                <span className="cuidado-title text-[2rem]">{p.price}</span> <span className="text-care-muted">{t(p.per)}</span>
              </p>
              <p className="text-[0.9375rem] text-care-muted">{t(`plans.${p.id}Desc`)}</p>
              <ul className="space-y-1.5 text-[0.9375rem]">
                {p.yes.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-care-green-ink" aria-hidden="true" />
                    {t(f)}
                  </li>
                ))}
                {p.no.map((f) => (
                  <li key={f} className="flex gap-2 text-care-muted">
                    <X className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                    {t(f)}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-2">
                <button type="button" className={`${p.primary ? "cuidado-btn" : "cuidado-btn-outline"} w-full`} onClick={elegir}>
                  {p.primary && <Sparkles className="h-5 w-5" aria-hidden="true" />}
                  {t(`plans.${p.id}Cta`)}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-center">
          <button type="button" className="cuidado-link inline-flex min-h-11 items-center" onClick={() => setModal(true)}>
            {t("plans.haveCode")}
          </button>
        </p>
      </AccessCard>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

/* sc-bloqueado (630–640). */
export function PruebaVencida() {
  const t = useTranslations("careAccess.trialEnded")
  const [modal, setModal] = useState(false)
  return (
    <PublicFrame>
      <AccessCard>
        <AccessNotice
          icon={<Hourglass className="h-8 w-8" />}
          tone="amber"
          title={t("title")}
          actions={
            <>
              <button type="button" className="cuidado-btn w-full" onClick={() => setModal(true)}>
                {t("activate")}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">
                <LogOut className="h-5 w-5" aria-hidden="true" />
                {t("signOut")}
              </Link>
            </>
          }
        >
          <p className="text-care-muted">{t("body")}</p>
        </AccessNotice>
      </AccessCard>
      {modal && <DemoModal onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

/* «¿Todavía no tenés cuenta? Creala» del ingreso: abre el código de invitación. */
export function CreateAccountToggle() {
  const t = useTranslations("careAccess.login")
  const [modal, setModal] = useState(false)
  return (
    <>
      <p className="text-center text-[0.9375rem]">
        {t("noAccount")}{" "}
        <button type="button" className="cuidado-link inline-flex min-h-11 items-center" onClick={() => setModal(true)}>
          {t("createIt")}
        </button>
      </p>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </>
  )
}
