"use client"
import { useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as Dialog from "@radix-ui/react-dialog"
import { BookOpen, Briefcase, Check, ChevronRight, CircleAlert, Ellipsis, Handshake, House, Leaf, LogOut, Plus, RefreshCw, Sparkles, User, UserPlus, Wallet, type LucideIcon } from "lucide-react"
import { firstName, type CarePerson } from "../proto/people"
import { usePersonalProfile } from "../proto/profile"
import { useToast } from "../proto/shell"
import { CareAccessProvider, useCareAccess } from "./access"
import { CloseButton, LogoutDialog, Mascota } from "./pieces"
import { lugarDe } from "@/lib/care/personal"
import { SECCIONES, tonoDe, type Seccion } from "@/lib/care/secciones"

// Marco del portal de cuidado (mockup 14): personas arriba, cinco destinos abajo (columna en
// escritorio), «Más» con el resto y una sola comprobación de acceso para toda la navegación.

const LOGOUT_FORM = "care-logout"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Secciones de una persona (rework L7): cuelgan de Inicio y se conservan al cambiar de persona.
const SECTIONS = ["medicacion", "indicaciones", "turnos", "tramites", "habitos", "avisos", "integrantes"] as const
type Section = (typeof SECTIONS)[number]
const isSection = (v: string | undefined): v is Section => SECTIONS.includes(v as Section)
type Screen = "inicio" | "diario" | "gastos" | "bienestar" | "para-vos" | "red" | "perfil" | "otra" | Section
type Route = { screen: Screen; person: "yo" | "pedida" | string | null; bare: boolean }

export function careRoute(pathname: string): Route {
  const [, a, b] = pathname.split("/").filter(Boolean)
  if (!a) return { screen: "inicio", person: "yo", bare: false }
  if (a === "diario" || a === "gastos" || a === "turnos") return { screen: a, person: "yo", bare: false }
  if (a === "bienestar" || a === "para-vos" || a === "red") return { screen: a, person: null, bare: false }
  if (a === "perfil" || a === "bienvenida" || a === "agregar") return { screen: "perfil", person: null, bare: true }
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

// Un color por persona, como hasta ahora; el texto usa la variante oscura (AA).
const TONES = [
  { bg: "#efedfb", ink: "#5446b5", ring: "#7b6fd4" },
  { bg: "#f9ecf2", ink: "#a3355e", ring: "#c4537e" },
  { bg: "#e8f4ec", ink: "#2a7a4e", ring: "#3ca064" },
  { bg: "#eaeefb", ink: "#3b4fae", ring: "#6478dc" },
  { bg: "#fbf1de", ink: "#85570d", ring: "#b8832a" },
  { bg: "#e5f2f2", ink: "#2b7575", ring: "#3ca0a0" },
]
export const personTone = (p: CarePerson | null) => (p?.colorIndex == null ? { bg: "var(--care-bg2)", ink: "var(--care-ink)", ring: "var(--care-ink)" } : TONES[p.colorIndex % TONES.length])

/** Nombre corto: el de pila, salvo que se repita; con el hospital si el nombre completo se repite. */
function shortName(p: CarePerson, all: CarePerson[]) {
  if (p.homonym) return `${p.name} · ${lugarDe(p)}`
  const first = firstName(p.name)
  return all.filter((o) => firstName(o.name).toLowerCase() === first.toLowerCase()).length > 1 ? p.name : first
}

function PersonChips({ people, current, screen, onPick, aliases }: { people: { yo: CarePerson | null; familiares: CarePerson[] }; current: string | null; screen: Screen; onPick: (name: string) => void; aliases: Record<string, { alias: string }> }) {
  const chip = (key: string, label: string, full: string, p: CarePerson | null) => {
    const on = current === key
    const t = personTone(p)
    return (
      <Link
        key={key}
        href={hrefFor(key, screen)}
        className="cuidado-chip shrink-0"
        style={{ background: t.bg, color: t.ink, boxShadow: on ? `inset 0 0 0 2px ${t.ring}` : undefined }}
        aria-current={on ? "page" : undefined}
        aria-label={`${full}${on ? " (estás viendo)" : ""}`}
        onClick={() => !on && onPick(key === "yo" ? "vos" : full)}
      >
        {on && <Check className="h-4 w-4" aria-hidden="true" />}
        {label}
      </Link>
    )
  }
  return (
    <nav aria-label="Personas" className="-mx-[18px] flex gap-2 overflow-x-auto px-[18px] pb-1 min-[680px]:-mx-6 min-[680px]:px-6">
      {chip("yo", "Yo", people.yo ? `Yo: ${people.yo.name}` : "Yo", null)}
      {people.familiares.map((p) => {
        // CU-10: el alias propio («Mamá») reemplaza al nombre corto; el nombre de la ficha queda para lectores de pantalla.
        const alias = aliases[p.circleId]?.alias.trim()
        const full = p.homonym ? `${p.name}, ${lugarDe(p)}` : p.name
        return chip(p.circleId, alias || shortName(p, people.familiares), alias ? `${alias}, ${full}` : full, p)
      })}
      <Link href="/cuidado/agregar" className="cuidado-chip shrink-0 border-dashed border-care-line-strong text-care-muted">
        <Plus className="h-4 w-4" aria-hidden="true" />
        Sumar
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

// CU-11: cada destino lleva el color de su sección (lib/care/secciones.ts).
const MAIN: { screen: Screen; seccion: Seccion; label: string; Icon: LucideIcon }[] = [
  { screen: "inicio", seccion: "inicio", label: "Inicio", Icon: House },
  { screen: "diario", seccion: "diario", label: "Diario", Icon: BookOpen },
  { screen: "gastos", seccion: "gastos", label: "Gastos", Icon: Wallet },
  { screen: "bienestar", seccion: "bienestar", label: "Bienestar", Icon: Leaf },
]
const MORE: { href: string; screen?: Screen; seccion: Seccion; label: string; sub: string; Icon: LucideIcon }[] = [
  { href: "/cuidado/para-vos", screen: "para-vos", seccion: "paravos", label: "Para vos", sub: "Lecturas y recursos", Icon: Sparkles },
  { href: "/cuidado/red", screen: "red", seccion: "red", label: "Red", sub: "Profesionales y servicios", Icon: Handshake },
  { href: "/cuidado/perfil", seccion: "perfil", label: "Mi perfil", sub: "Tus datos y lo que te gusta", Icon: User },
  { href: "/cuidado/agregar", seccion: "agregar", label: "Sumar a otra persona", sub: "Un familiar que comparte el cuidado u otra persona", Icon: UserPlus },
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
  const pathname = usePathname()
  const access = useCareAccess()
  const toast = useToast()
  const [more, setMore] = useState(false)
  const [logout, setLogout] = useState(false)
  // Al cancelar la salida el foco vuelve a quien la pidió (o a «Más» si se pidió desde la hoja).
  const returnRef = useRef<HTMLElement | null>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const route = careRoute(pathname)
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
  const wide = route.screen === "inicio"
  const width = wide ? "max-w-[1100px]" : "max-w-[960px]"
  const activeMain = (s: Screen) => route.screen === s || (s === "inicio" && isSection(route.screen))
  const moreActive = route.screen === "para-vos" || route.screen === "red"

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
            <p className="font-medium">No pudimos comprobar tu acceso.</p>
            <p className="text-[0.9375rem]">Reintentá cuando tengas conexión. Mientras tanto no mostramos datos de las personas que cuidás.</p>
            <button type="button" className="cuidado-btn-outline" onClick={access.retry}>
              <RefreshCw className="h-5 w-5" aria-hidden="true" />
              Reintentar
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
            Cargando tu espacio…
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
      Saltar al contenido
    </a>
  )

  if (route.bare)
    return (
      <div className="care-root care-frame">
        {skip}
        {logoutForm}
        <main id="care-content" tabIndex={-1} data-tono={tonoDe(pathname)} className="focus:outline-none">
          {status}
          {content}
        </main>
      </div>
    )

  const navItem = (s: Screen, seccion: Seccion, label: string, Icon: LucideIcon, href: string) => (
    <Link
      key={href}
      href={href}
      data-tono={SECCIONES[seccion]}
      aria-current={activeMain(s) ? "page" : undefined}
      className={`cuidado-nav-item cuidado-nav-sec flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] ${activeMain(s) ? "font-medium" : "text-care-ink hover:bg-care-bg2"}`}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      {label}
    </Link>
  )
  const mainHref = (s: Screen) => (s === "bienestar" ? "/cuidado/bienestar" : hrefFor(ctx, s))

  return (
    <div className="care-root care-frame min-h-[100dvh] lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      {skip}
      {logoutForm}
      <aside aria-label="Menú del portal" className="sticky top-0 hidden h-[100dvh] flex-col gap-6 overflow-y-auto border-r border-care-line bg-care-surface p-4 lg:flex">
        <Link href="/cuidado" className="cuidado-nav-item flex items-center gap-3 rounded-xl px-2 py-1">
          <Mascota className="h-11 w-auto" />
          <span className="cuidado-title text-[1.125rem]">Bata Gris</span>
        </Link>
        <nav aria-label="Principal" className="space-y-1">
          {MAIN.map(({ screen, seccion, label, Icon }) => navItem(screen, seccion, label, Icon, mainHref(screen)))}
        </nav>
        <div className="space-y-1 border-t border-care-line pt-4">
          {MORE.map(({ href, screen, seccion, label, Icon }) => navItem(screen ?? ("otra" as Screen), seccion, label, Icon, href))}
        </div>
        <div className="mt-auto space-y-1 border-t border-care-line pt-4">
          {profileName && <p className="px-3 pb-1 text-[0.8125rem] text-care-muted">{profileName}</p>}
          {work && (
            <a href={work} className="cuidado-nav-item flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] hover:bg-care-bg2">
              <Briefcase className="h-5 w-5" aria-hidden="true" />
              Ir al trabajo
            </a>
          )}
          <button
            type="button"
            onClick={(e) => {
              returnRef.current = e.currentTarget
              setLogout(true)
            }}
            className="cuidado-nav-item flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[0.9375rem] hover:bg-care-bg2"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
            Salir
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-care-line bg-care-surface pb-2 pt-[max(.75rem,env(safe-area-inset-top))] lg:pt-4">
          <div className={`mx-auto ${width} space-y-2 px-[18px] min-[680px]:px-6`}>
            <Link href="/cuidado" className="cuidado-nav-item flex w-fit items-center gap-2 rounded-xl lg:hidden">
              <Mascota className="h-9 w-auto" />
              <span className="cuidado-title text-[1.0625rem]">Bata Gris</span>
            </Link>
            {view && verified ? <PersonChips people={people} current={person} screen={route.screen === "bienestar" || route.screen === "para-vos" || route.screen === "red" ? "inicio" : route.screen} onPick={(name) => toast(`Viendo a ${name}`, "info")} aliases={profile.data?.personas ?? {}} /> : <ChipsSkeleton />}
          </div>
        </header>
        <main id="care-content" tabIndex={-1} data-tono={tonoDe(pathname)} className="pb-[calc(6rem+env(safe-area-inset-bottom))] focus:outline-none lg:pb-12">
          {status}
          {content}
        </main>
      </div>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-care-line bg-care-surface px-1 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden">
        {MAIN.map(({ screen, seccion, label, Icon }) => (
          <Link key={screen} href={mainHref(screen)} data-tono={SECCIONES[seccion]} aria-current={activeMain(screen) ? "page" : undefined} className={`cuidado-nav-item flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[0.8125rem] ${activeMain(screen) ? "font-medium text-[color:var(--sec-ink)]" : "text-care-muted"}`}>
            <span className={`grid h-8 w-14 place-items-center rounded-full text-[color:var(--sec-ink)] ${activeMain(screen) ? "bg-[var(--sec-soft)] shadow-[inset_0_0_0_1px_var(--sec-line)]" : ""}`}>
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            {label}
          </Link>
        ))}
        <Dialog.Root open={more} onOpenChange={setMore}>
          <Dialog.Trigger ref={moreRef} className={`cuidado-nav-item flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[0.8125rem] ${moreActive ? "font-medium text-care-purple-ink" : "text-care-muted"}`}>
            <span className={`grid h-8 w-14 place-items-center rounded-full ${moreActive ? "bg-care-purple-soft" : ""}`}>
              <Ellipsis className="h-5 w-5" aria-hidden="true" />
            </span>
            Más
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
                  <Dialog.Title className="font-medium">{profileName ?? "Más opciones"}</Dialog.Title>
                  {cared.length > 0 && <p className="text-[0.875rem] text-care-muted">Cuida a {cared.length > 1 ? `${cared.slice(0, -1).join(", ")} y a ${cared.at(-1)}` : cared[0]}</p>}
                </div>
                <Dialog.Close className="cuidado-btn-ghost h-11 w-11 justify-center p-0 text-care-muted">
                  <CloseButton label="Cerrar" />
                </Dialog.Close>
              </div>
              <div className="h-px bg-care-bg2" />
              <nav aria-label="Más opciones" className="py-1">
                {MORE.map(({ href, screen, seccion, label, sub, Icon }) => (
                  <Link key={href} href={href} onClick={() => setMore(false)} data-tono={SECCIONES[seccion]} aria-current={screen && route.screen === screen ? "page" : undefined} className="cuidado-nav-item flex min-h-14 items-center gap-3 rounded-2xl px-3 hover:bg-care-bg2">
                    <span className="cuidado-icon-sec h-10 w-10">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{label}</span>
                      <span className="block text-[0.875rem] text-care-muted">{sub}</span>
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
                      <span className="block font-medium">Ir al trabajo</span>
                      <span className="block text-[0.875rem] text-care-muted">Volver a la app clínica</span>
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
                Salir
              </button>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </nav>
      <LogoutDialog open={logout} onOpenChange={setLogout} form={LOGOUT_FORM} returnFocus={() => returnRef.current} />
    </div>
  )
}
