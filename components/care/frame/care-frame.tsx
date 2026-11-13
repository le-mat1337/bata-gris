"use client"
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import * as Dialog from "@radix-ui/react-dialog"
import { BookOpen, Briefcase, CalendarCheck, CalendarDays, Check, ChevronRight, CircleAlert, Ellipsis, Handshake, House, Leaf, LogOut, Plus, RefreshCw, Sparkles, User, UserPlus, Wallet, type LucideIcon } from "lucide-react"
import { firstName, type CarePerson } from "../proto/people"
import { usePersonalProfile } from "../proto/profile"
import { useToast } from "../proto/shell"
import { CareAccessProvider, useCareAccess } from "./access"
import { CloseButton, LogoutDialog } from "./pieces"
import { LogoTile } from "@/components/brand/logo"
import { lugarDe } from "@/lib/care/personal"
import type { Translator } from "@/lib/i18n/types"
import { SECCIONES, tonoDe, type Seccion } from "@/lib/care/secciones"
import { tonoPersona } from "@/lib/care/personas"
import { SECCIONES_PERSONA } from "./secciones-persona"

// Marco del portal de cuidado (mockup 14): personas arriba, cinco destinos abajo (columna en
// escritorio), «Más» con el resto y una sola comprobación de acceso para toda la navegación.
// L9 (mockup 23): en escritorio, las secciones de la persona van en el menú bajo su nombre; en el celular, en una
// tira de pestañas debajo de las personas. «Sumar» y «Mi perfil» quedan dentro del marco.

const LOGOUT_FORM = "care-logout"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Secciones de una persona (rework L7): cuelgan de Inicio y se conservan al cambiar de persona.
const SECTIONS = ["medicacion", "indicaciones", "turnos", "tramites", "habitos", "avisos", "integrantes"] as const
type Section = (typeof SECTIONS)[number]
const isSection = (v: string | undefined): v is Section => SECTIONS.includes(v as Section)
type Screen = "inicio" | "hoy" | "diario" | "gastos" | "bienestar" | "para-vos" | "red" | "perfil" | "agregar" | "otra" | Section
type Route = { screen: Screen; person: "yo" | "pedida" | string | null; bare: boolean }

/** `nuevo`: perfil del primer ingreso, que como la bienvenida queda fuera del marco. */
export function careRoute(pathname: string, nuevo = false): Route {
  const [, a, b] = pathname.split("/").filter(Boolean)
  if (!a) return { screen: "inicio", person: "yo", bare: false }
  if (a === "diario" || a === "gastos" || a === "turnos") return { screen: a, person: "yo", bare: false }
  if (a === "hoy") return { screen: "hoy", person: null, bare: false }
  if (a === "bienestar" || a === "para-vos" || a === "red") return { screen: a, person: null, bare: false }
  if (a === "agregar") return { screen: "agregar", person: null, bare: false }
  if (a === "perfil" || a === "bienvenida") return { screen: "perfil", person: null, bare: a === "bienvenida" || nuevo }
  if (a === "avisos") return { screen: "inicio", person: "pedida", bare: false }
  if (UUID.test(a)) return { screen: b === "diario" || b === "gastos" || isSection(b) ? b : "inicio", person: a, bare: false }
  return { screen: "otra", person: null, bare: false }
}

const hrefFor = (person: string, screen: Screen) => {
  const base = person === "yo" ? "/cuidado" : `/cuidado/${person}`
  if (screen === "diario" || screen === "gastos") return `${base}/${screen}`
  // «Yo» sin círculo propio solo tiene sus turnos; el resto de las secciones vuelve a su inicio.
  if (isSection(screen)) return person === "yo" ? (screen === "turnos" ? "/cuidado/turnos" : base) : `${base}/${screen}`
  return base
}

// Un color por persona (C1, ADR-037): violeta para vos, azules para la familia (lib/care/personas.ts). El texto usa
// la variante oscura (AA).
export const personTone = (p: CarePerson | null) => {
  const t = tonoPersona(p?.colorIndex ?? null)
  return { bg: t.soft, ink: t.ink, ring: t.strong }
}

/** Nombre corto: el de pila, salvo que se repita; con el hospital si el nombre completo se repite. */
function shortName(p: CarePerson, all: CarePerson[], tw: Translator<"careWellbeing">) {
  if (p.homonym) return `${p.name} · ${lugarDe(p, tw)}`
  const first = firstName(p.name)
  return all.filter((o) => firstName(o.name).toLowerCase() === first.toLowerCase()).length > 1 ? p.name : first
}

/** Nombre visible de una persona en el marco: su alias propio o el nombre corto. */
export function personLabel(p: CarePerson, all: CarePerson[], aliases: Record<string, { alias: string }>, tw: Translator<"careWellbeing">) {
  return aliases[p.circleId]?.alias.trim() || shortName(p, all, tw)
}

function PersonChips({ people, current, screen, onPick, aliases }: { people: { yo: CarePerson | null; familiares: CarePerson[] }; current: string | null; screen: Screen; onPick: (name: string | null) => void; aliases: Record<string, { alias: string }> }) {
  const t = useTranslations("careShell.frame")
  const tw = useTranslations("careWellbeing")
  const chip = (key: string, label: string, full: string, p: CarePerson | null) => {
    const on = current === key
    const tone = personTone(p)
    return (
      <Link
        key={key}
        href={hrefFor(key, screen)}
        className="cuidado-chip shrink-0"
        style={{ background: tone.bg, color: tone.ink, boxShadow: on ? `inset 0 0 0 2px ${tone.ring}` : undefined }}
        aria-current={on ? "page" : undefined}
        aria-label={on ? t("current", { name: full }) : full}
        onClick={() => !on && onPick(key === "yo" ? null : full)}
      >
        {on && <Check className="h-4 w-4" aria-hidden="true" />}
        {label}
      </Link>
    )
  }
  return (
    <nav aria-label={t("people")} className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] pb-1 min-[680px]:-mx-6 min-[680px]:px-6">
      {chip("yo", t("me"), people.yo ? t("meNamed", { name: people.yo.name }) : t("me"), null)}
      {people.familiares.map((p) => {
        // CU-10: el alias propio («Mamá») reemplaza al nombre corto; el nombre de la ficha queda para lectores de pantalla.
        const alias = aliases[p.circleId]?.alias.trim()
        const full = p.homonym ? `${p.name}, ${lugarDe(p, tw)}` : p.name
        return chip(p.circleId, personLabel(p, people.familiares, aliases, tw), alias ? `${alias}, ${full}` : full, p)
      })}
      <Link href="/cuidado/agregar" className="cuidado-chip shrink-0 border-dashed border-care-line-strong text-care-muted">
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("add")}
      </Link>
    </nav>
  )
}

function ChipsSkeleton() {
  return (
    <div className="flex gap-2 pb-1" aria-hidden="true">
      {[56, 72, 64].map((w) => (
        <span key={w} className="cuidado-skel h-11 rounded-full" style={{ width: w }} />
      ))}
    </div>
  )
}

type NavLink = { key: string; seccion: Seccion; label: string; Icon: LucideIcon; href: string; on: boolean }

/** L9: secciones de la persona en el celular, debajo de las personas; la abierta queda marcada y a la vista. */
function PersonTabs({ label, items }: { label: string; items: NavLink[] }) {
  const ref = useRef<HTMLElement>(null)
  const current = items.find((i) => i.on)?.key
  useEffect(() => {
    const nav = ref.current
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav && el) nav.scrollLeft = el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2
  }, [current])
  return (
    <nav ref={ref} aria-label={label} className="cuidado-tabs relative -mx-[18px] px-[18px] min-[680px]:-mx-6 min-[680px]:px-6">
      {items.map(({ key, seccion, label: text, Icon, href, on }) => (
        <Link key={key} href={href} data-tono={SECCIONES[seccion]} aria-current={on ? "page" : undefined} className="cuidado-tab">
          <Icon className="h-[1.125rem] w-[1.125rem]" aria-hidden="true" />
          {text}
        </Link>
      ))}
    </nav>
  )
}

// CU-11: cada destino lleva el color de su sección (lib/care/secciones.ts).
// C1 (ADR-037): «Hoy» entra en la barra del celular; «Bienestar» pasa a «Más» y queda a un toque desde el inicio.
// Textos en messages/*/careShell.json (`nav.<clave>` y `nav.<clave>Sub`).
const MAIN: { screen: Screen; seccion: Seccion; label: "home" | "today" | "journal" | "expenses"; Icon: LucideIcon }[] = [
  { screen: "inicio", seccion: "inicio", label: "home", Icon: House },
  { screen: "hoy", seccion: "hoy", label: "today", Icon: CalendarCheck },
  { screen: "diario", seccion: "diario", label: "journal", Icon: BookOpen },
  { screen: "gastos", seccion: "gastos", label: "expenses", Icon: Wallet },
]
const MORE: { href: string; screen?: Screen; seccion: Seccion; label: "wellbeing" | "forYou" | "network" | "profile" | "add"; Icon: LucideIcon }[] = [
  { href: "/cuidado/bienestar", screen: "bienestar", seccion: "bienestar", label: "wellbeing", Icon: Leaf },
  { href: "/cuidado/para-vos", screen: "para-vos", seccion: "paravos", label: "forYou", Icon: Sparkles },
  { href: "/cuidado/red", screen: "red", seccion: "red", label: "network", Icon: Handshake },
  { href: "/cuidado/perfil", screen: "perfil", seccion: "perfil", label: "profile", Icon: User },
  { href: "/cuidado/agregar", screen: "agregar", seccion: "agregar", label: "add", Icon: UserPlus },
]

function initials(name: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?"
}

export function CareFrame({ work, children }: { work: string | null; children: ReactNode }) {
  return (
    <CareAccessProvider>
      <Frame work={work}>{children}</Frame>
    </CareAccessProvider>
  )
}

function Frame({ work, children }: { work: string | null; children: ReactNode }) {
  const t = useTranslations("careShell")
  const tw = useTranslations("careWellbeing")
  const pathname = usePathname()
  const access = useCareAccess()
  const toast = useToast()
  const [more, setMore] = useState(false)
  const [logout, setLogout] = useState(false)
  // Al cancelar la salida el foco vuelve a quien la pidió (o a «Más» si se pidió desde la hoja).
  const returnRef = useRef<HTMLElement | null>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const nuevo = useSearchParams().get("nuevo") === "1"
  const route = careRoute(pathname, nuevo)
  const { people, view, verified, error } = access
  const profile = usePersonalProfile(Boolean(view && verified))
  const requested = route.person === "pedida" ? access.target.circleId : route.person
  const person = requested && requested === people.yo?.circleId ? "yo" : requested
  // La última persona vista guía los destinos desde las pantallas personales (Bienestar, Red…).
  const [last, setLast] = useState("yo")
  if (person && person !== last) setLast(person)
  const ctx = person ?? last
  const profileName = view?.session.profile?.name ?? null
  const cared = people.familiares.map((p) => firstName(p.name))
  const wide = route.screen === "inicio" || route.screen === "agregar"
  const width = wide ? "max-w-[1100px]" : "max-w-[960px]"
  // L9: «Inicio» solo en el inicio; dentro de una sección la marcan el menú o la tira de pestañas.
  const activeMain = (s: Screen) => route.screen === s
  const moreActive = route.screen === "bienestar" || route.screen === "para-vos" || route.screen === "red" || route.screen === "perfil" || route.screen === "agregar"
  // L9: lo de la persona que se está viendo (o la última vista), en el menú bajo su nombre y en la tira del celular.
  const aliases = profile.data?.personas ?? {}
  const own = ctx === "yo"
  const ctxPerson = own ? people.yo : (people.familiares.find((p) => p.circleId === ctx) ?? null)
  const ctxCircle = ctxPerson?.circleId ?? null
  const ctxName = own ? t("frame.me") : ctxPerson && personLabel(ctxPerson, people.familiares, aliases, tw)
  const home = own ? "/cuidado" : `/cuidado/${ctx}`
  const mine = person === ctx
  // C1: la banda del encabezado lleva el color de la persona de la que habla la página; si no es un familiar, el de vos.
  const pagePerson = person && person !== "yo" ? (people.familiares.find((p) => p.circleId === person) ?? null) : null
  const tono = tonoPersona(pagePerson?.colorIndex ?? null)
  const perVars = { "--per": tono.strong, "--per-ink": tono.ink, "--per-soft": tono.soft, "--per-line": tono.line } as CSSProperties
  const on = (s: Screen) => mine && (route.screen === s || (s === "habitos" && route.screen === "avisos"))
  const sectionLinks = (short: boolean): NavLink[] =>
    SECCIONES_PERSONA.map(({ slug, seccion, Icon }) => ({ key: slug, seccion, label: t(short ? `sections.${slug}.short` : `sections.${slug}.label`), Icon, href: `/cuidado/${ctxCircle}/${slug}`, on: on(slug) }))
  const inicio: NavLink = { key: "inicio", seccion: "inicio", label: t("nav.home"), Icon: House, href: home, on: on("inicio") }
  const personLinks: NavLink[] = [
    inicio,
    { key: "diario", seccion: "diario", label: t("nav.journal"), Icon: BookOpen, href: own ? "/cuidado/diario" : `${home}/diario`, on: on("diario") },
    { key: "gastos", seccion: "gastos", label: t("nav.expenses"), Icon: Wallet, href: own ? "/cuidado/gastos" : `${home}/gastos`, on: on("gastos") },
    // «Yo» sin círculo propio solo tiene sus turnos.
    ...(ctxCircle ? sectionLinks(false) : [{ key: "turnos", seccion: "turnos" as const, label: t("frame.yourAppointments"), Icon: CalendarDays, href: "/cuidado/turnos", on: on("turnos") }]),
  ]
  const personScreen = route.screen === "inicio" || route.screen === "diario" || route.screen === "gastos" || isSection(route.screen)
  const tabLinks = ctxCircle && mine && personScreen ? [inicio, ...sectionLinks(true)] : null
  const espacio: NavLink[] = [
    { key: "bienestar", seccion: "bienestar", label: t("nav.wellbeing"), Icon: Leaf, href: "/cuidado/bienestar", on: route.screen === "bienestar" },
    { key: "para-vos", seccion: "paravos", label: t("nav.forYou"), Icon: Sparkles, href: "/cuidado/para-vos", on: route.screen === "para-vos" },
    { key: "red", seccion: "red", label: t("nav.network"), Icon: Handshake, href: "/cuidado/red", on: route.screen === "red" },
  ]

  const logoutForm = (
    <form hidden id={LOGOUT_FORM} action="/logout" method="post" onSubmit={() => access.leave()}>
      <input type="hidden" name="care" value="1" />
    </form>
  )
  const status = !verified && (
    <div className={`mx-auto ${width} space-y-5 px-[18px] pt-5 min-[680px]:px-6`}>
      {error ? (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4">
          <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-care-danger-ink" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-3">
            <p className="font-medium">{t("frame.accessErrorTitle")}</p>
            <p className="text-[0.9375rem]">{t("frame.accessErrorBody")}</p>
            <button type="button" className="cuidado-btn-outline" onClick={access.retry}>
              <RefreshCw className="h-5 w-5" aria-hidden="true" />
              {t("frame.retry")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-3" aria-hidden="true">
            <div className="cuidado-skel h-8 w-2/3" />
            <div className="cuidado-skel h-4 w-1/2" />
          </div>
          <div className="cuidado-card space-y-3 p-5" aria-hidden="true">
            <div className="cuidado-skel h-4 w-1/3" />
            <div className="cuidado-skel h-5 w-3/4" />
            <div className="cuidado-skel h-4 w-1/2" />
          </div>
          <p role="status" className="text-center text-[0.9375rem] text-care-muted">
            {t("frame.loading")}
          </p>
        </>
      )}
    </div>
  )
  const content = (
    <div key={view?.account ?? "sin-cuenta"} hidden={!verified} inert={!verified} style={{ display: verified ? "contents" : undefined }}>
      {children}
    </div>
  )
  const skip = (
    <a href="#care-content" className="sr-only z-[70] rounded-xl bg-care-surface px-4 py-3 font-medium focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
      {t("frame.skipToContent")}
    </a>
  )

  if (route.bare)
    return (
      <div className="care-root care-frame">
        {skip}
        {logoutForm}
        <main id="care-content" tabIndex={-1} data-tono={tonoDe(pathname)} style={perVars} className="focus:outline-none">
          {status}
          {content}
        </main>
      </div>
    )

  const navLink = ({ key, seccion, label, Icon, href, on: current }: NavLink) => (
    <Link key={key} href={href} data-tono={SECCIONES[seccion]} aria-current={current ? "page" : undefined} className="cuidado-nav-item cuidado-nav-sec flex min-h-11 items-center gap-3 rounded-xl px-3 hover:bg-care-bg2">
      <Icon className="h-5 w-5" aria-hidden="true" />
      {label}
    </Link>
  )
  const mainHref = (s: Screen) => (s === "hoy" ? "/cuidado/hoy" : hrefFor(ctx, s))

  return (
    <div className="care-root care-frame min-h-[100dvh] lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      {skip}
      {logoutForm}
      <aside aria-label={t("frame.menu")} className="sticky top-0 hidden h-[100dvh] flex-col gap-4 overflow-y-auto border-r border-care-line bg-care-surface px-4 pb-4 pt-5 lg:flex">
        <Link href="/cuidado" className="cuidado-nav-item flex items-center gap-3 rounded-xl px-2">
          <LogoTile size={44} />
          <span className="cuidado-title text-[1.1875rem]">Bata Gris</span>
        </Link>
        {/* C1: «Tu día de hoy» junta a todas las personas, por eso va fuera del bloque de la persona. */}
        {view && verified && <div className="border-t border-care-line pt-3">{navLink({ key: "hoy", seccion: "hoy", label: t("frame.today"), Icon: CalendarCheck, href: "/cuidado/hoy", on: route.screen === "hoy" })}</div>}
        {view && verified && ctxName && (
          <nav aria-label={own ? t("frame.yours") : t("frame.personMenu", { name: ctxName ?? "" })} className="space-y-0.5 border-t border-care-line pt-3">
            <p className="cuidado-menu-label" aria-hidden="true">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: personTone(ctxPerson).ring }} />
              <span className="truncate">{ctxName}</span>
            </p>
            {personLinks.map(navLink)}
          </nav>
        )}
        <nav aria-label={t("frame.yourSpace")} className="space-y-0.5 border-t border-care-line pt-3">
          <p className="cuidado-menu-label" aria-hidden="true">
            {t("frame.yourSpace")}
          </p>
          {espacio.map(navLink)}
        </nav>
        <div className="mt-auto space-y-0.5 border-t border-care-line pt-3">
          {navLink({ key: "agregar", seccion: "agregar", label: t("frame.addPerson"), Icon: UserPlus, href: "/cuidado/agregar", on: route.screen === "agregar" })}
          <Link href="/cuidado/perfil" data-tono={SECCIONES.perfil} aria-current={route.screen === "perfil" ? "page" : undefined} className="cuidado-nav-item cuidado-nav-sec flex min-h-12 items-center gap-3 rounded-xl px-3 hover:bg-care-bg2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-care-cobalt-soft text-[0.8125rem] font-bold text-care-cobalt-ink" aria-hidden="true">
              {initials(profileName)}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block">{t("frame.myProfile")}</span>
              {profileName && <span className="block truncate text-[0.9375rem] font-normal text-care-muted">{profileName}</span>}
            </span>
          </Link>
          {work && (
            <a href={work} className="cuidado-nav-item flex min-h-11 items-center gap-3 rounded-xl px-3 hover:bg-care-bg2">
              <Briefcase className="h-5 w-5" aria-hidden="true" />
              {t("frame.goToWork")}
            </a>
          )}
          <button
            type="button"
            onClick={(e) => {
              returnRef.current = e.currentTarget
              setLogout(true)
            }}
            className="cuidado-nav-item flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-care-bg2"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
            {t("frame.signOut")}
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-care-line bg-care-surface pb-2 pt-[max(.75rem,env(safe-area-inset-top))] lg:pt-4">
          <div className={`mx-auto ${width} space-y-2 px-[18px] min-[680px]:px-6`}>
            <Link href="/cuidado" className="cuidado-nav-item flex w-fit items-center gap-2 rounded-xl lg:hidden">
              <LogoTile size={36} />
              <span className="cuidado-title text-[1.0625rem]">Bata Gris</span>
            </Link>
            {view && verified ? <PersonChips people={people} current={person} screen={route.screen === "bienestar" || route.screen === "para-vos" || route.screen === "red" ? "inicio" : route.screen} onPick={(name) => toast(name ? t("frame.viewing", { name }) : t("frame.viewingSelf"), "info")} aliases={aliases} /> : <ChipsSkeleton />}
            {view && verified && tabLinks && (
              <div className="lg:hidden">
                <PersonTabs label={own ? t("frame.yourSections") : t("frame.personSections", { name: ctxName ?? "" })} items={tabLinks} />
              </div>
            )}
          </div>
        </header>
        <main id="care-content" tabIndex={-1} data-tono={tonoDe(pathname)} style={perVars} className="pb-[calc(6rem+env(safe-area-inset-bottom))] focus:outline-none lg:pb-12">
          {status}
          {content}
        </main>
      </div>
      <nav aria-label={t("frame.main")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-care-line bg-care-surface px-1 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden">
        {MAIN.map(({ screen, seccion, label, Icon }) => (
          <Link key={screen} href={mainHref(screen)} data-tono={SECCIONES[seccion]} aria-current={activeMain(screen) ? "page" : undefined} className={`cuidado-nav-item flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[0.8125rem] ${activeMain(screen) ? "font-medium text-[color:var(--sec-ink)]" : "text-care-muted"}`}>
            <span className={`grid h-8 w-14 place-items-center rounded-full text-[color:var(--sec-ink)] ${activeMain(screen) ? "bg-[var(--sec-soft)] shadow-[inset_0_0_0_1px_var(--sec-line)]" : ""}`}>
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            {t(`nav.${label}`)}
          </Link>
        ))}
        <Dialog.Root open={more} onOpenChange={setMore}>
          <Dialog.Trigger ref={moreRef} className={`cuidado-nav-item flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[0.8125rem] ${moreActive ? "font-medium text-care-purple-ink" : "text-care-muted"}`}>
            <span className={`grid h-8 w-14 place-items-center rounded-full ${moreActive ? "bg-care-purple-soft" : ""}`}>
              <Ellipsis className="h-5 w-5" aria-hidden="true" />
            </span>
            {t("frame.more")}
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-[#2a214866] lg:hidden" />
            <Dialog.Content className="cuidado-font fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-care-surface px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-12px_40px_rgba(33,26,46,.18)] lg:hidden" aria-describedby={undefined}>
              <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-care-bg2" aria-hidden="true" />
              <div className="flex items-center gap-3 px-3 py-2">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-care-bg2 font-medium" aria-hidden="true">
                  {initials(profileName)}
                </span>
                <div className="min-w-0 flex-1">
                  <Dialog.Title className="font-medium">{profileName ?? t("frame.moreOptions")}</Dialog.Title>
                  {cared.length > 0 && <p className="text-[0.9375rem] text-care-muted">{t("frame.caresFor", { count: cared.length, rest: cared.slice(0, -1).join(", "), last: cared.at(-1) ?? "" })}</p>}
                </div>
                <Dialog.Close className="cuidado-btn-ghost h-11 w-11 justify-center p-0 text-care-muted">
                  <CloseButton label={t("frame.close")} />
                </Dialog.Close>
              </div>
              <div className="h-px bg-care-bg2" />
              <nav aria-label={t("frame.moreOptions")} className="py-1">
                {MORE.map(({ href, screen, seccion, label, Icon }) => (
                  <Link key={href} href={href} onClick={() => setMore(false)} data-tono={SECCIONES[seccion]} aria-current={screen && route.screen === screen ? "page" : undefined} className="cuidado-nav-item flex min-h-14 items-center gap-3 rounded-2xl px-3 hover:bg-care-bg2">
                    <span className="cuidado-icon-sec h-10 w-10">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{t(`nav.${label}`)}</span>
                      <span className="block text-[0.9375rem] text-care-muted">{t(`nav.${label}Sub`)}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 text-care-subtle" aria-hidden="true" />
                  </Link>
                ))}
                {work && (
                  <a href={work} className="cuidado-nav-item flex min-h-14 items-center gap-3 rounded-2xl px-3 hover:bg-care-bg2">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-care-purple-soft text-care-purple-ink">
                      <Briefcase className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{t("frame.goToWork")}</span>
                      <span className="block text-[0.9375rem] text-care-muted">{t("frame.goToWorkSub")}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 text-care-subtle" aria-hidden="true" />
                  </a>
                )}
              </nav>
              <div className="h-px bg-care-bg2" />
              <button
                type="button"
                className="cuidado-nav-item flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left font-medium text-care-danger-ink"
                onClick={() => {
                  returnRef.current = moreRef.current
                  setMore(false)
                  setLogout(true)
                }}
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
                {t("frame.signOut")}
              </button>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </nav>
      <LogoutDialog open={logout} onOpenChange={setLogout} form={LOGOUT_FORM} returnFocus={() => returnRef.current} />
    </div>
  )
}
