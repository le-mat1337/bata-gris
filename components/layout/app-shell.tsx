/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"

import { useState } from "react"
import { ListMemoryProvider } from "@/components/patients/list-memory"
import { NewConsultationButton, NewConsultationProvider } from "@/components/consultations/new-consultation-dialog"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTranslations } from "next-intl"
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Heart,
  Home,
  LogOut,
  MoreHorizontal,
  Plus,
  ShieldCheck,
  UserRound,
  type LucideIcon,
  Download,
} from "lucide-react"
import { AccountAvatar } from "@/components/layout/account-avatar"
import { BrandMark } from "@/components/layout/brand-mark"
import { InstallIosDialog, useInstall } from "@/components/brand/install"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import type { Translator } from "@/lib/i18n/types"
import { cn } from "@/lib/utils"

export type ShellAccount = {
  name: string
  role: "doctor" | "secretary"
  licenseNumber: string
  hospitalName?: string
  hasCare: boolean
  isAdmin: boolean
}

// La etiqueta de cada destino sale de staffShell.nav.<key>.
type Destination = { href: string; key: "home" | "schedule" | "patients" | "consultations" | "metrics"; icon: LucideIcon }

const destinations: Destination[] = [
  { href: "/inicio", key: "home", icon: Home },
  { href: "/schedule", key: "schedule", icon: CalendarDays },
  { href: "/patients", key: "patients", icon: UserRound },
  { href: "/consultations", key: "consultations", icon: ClipboardList },
  { href: "/metrics", key: "metrics", icon: BarChart3 },
]

// En móvil la barra lleva hasta cuatro destinos más «Más»; Métricas pasa a «Más» (mockup 01).
const MOBILE_IN_MORE = new Set(["/metrics"])

const isActive = (pathname: string, href: string) => pathname.startsWith(href)

export function accountDetail(account: Pick<ShellAccount, "role" | "licenseNumber" | "hospitalName">, t: Translator<"staffShell">) {
  const role = account.role === "doctor" ? t("account.license", { number: account.licenseNumber }) : t("account.receptionist")
  return account.hospitalName ? `${role} · ${account.hospitalName}` : role
}

function LogoutForm({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <form action="/logout" method="post" className={className}>
      {children}
    </form>
  )
}

export function AppShell({ children, account }: { children: React.ReactNode; account: ShellAccount }) {
  const t = useTranslations("staffShell")
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const doctor = account.role === "doctor"
  const visible = doctor ? destinations : destinations.filter((d) => ["/schedule", "/patients"].includes(d.href))
  const mobile = visible.filter((d) => !MOBILE_IN_MORE.has(d.href))
  const inMore = visible.filter((d) => MOBILE_IN_MORE.has(d.href))
  const moreActive = inMore.some((d) => isActive(pathname, d.href)) || pathname.startsWith("/profile")
  const detail = accountDetail(account, t)
  const install = useInstall()
  // Al cerrar los pasos de iPhone, el foco vuelve a lo que abrió el menú: «Mi cuenta» en escritorio o «Más» en el
  // celular. Se buscan por una marca propia, no por su texto (que cambia con el idioma).
  const installReturn = () =>
    [...document.querySelectorAll<HTMLElement>("[data-install-return]")].find((el) => el.offsetParent !== null) ?? null

  return (
    <ListMemoryProvider>
      <NewConsultationProvider>
        <div className="app-shell min-h-dvh">
          <a
            href="#contenido"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface focus:p-4"
          >
            {t("nav.skipToContent")}
          </a>
          <header className="app-header sticky top-0 z-30 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex min-h-16 max-w-page items-center gap-3 px-4 sm:px-6">
              <Link href="/inicio" aria-label={t("nav.homeLink")} className="rounded-control">
                <BrandMark />
              </Link>
              <nav aria-label={t("nav.main")} className="ml-4 hidden items-center gap-1 lg:flex">
                {visible.map(({ href, key, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    aria-current={isActive(pathname, href) ? "page" : undefined}
                    className="app-navigation flex min-h-11 items-center gap-2 rounded-control px-3 text-body-sm font-medium"
                  >
                    <Icon className="h-[1.125rem] w-[1.125rem] shrink-0" aria-hidden="true" />
                    {t(`nav.${key}`)}
                  </Link>
                ))}
              </nav>
              <div className="ml-auto flex items-center gap-2">
                {doctor && (
                  <NewConsultationButton className="gap-1.5 whitespace-nowrap px-2.5 text-body-sm font-semibold sm:px-3 lg:gap-2 lg:px-4">
                    <Plus aria-hidden="true" />
                    {t("nav.newConsultation")}
                  </NewConsultationButton>
                )}
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger
                    data-install-return=""
                    aria-label={t("account.menu", { name: account.name })}
                    className="hidden min-h-11 items-center gap-2 rounded-control px-2 text-ink hover:bg-surface-muted lg:inline-flex"
                  >
                    <AccountAvatar name={account.name} />
                    <span className="hidden max-w-44 truncate text-body-sm font-medium xl:inline">{account.name}</span>
                    <ChevronDown className="h-[1.125rem] w-[1.125rem] text-ink-muted" aria-hidden="true" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)] rounded-card p-2">
                    <div className="flex items-center gap-3 px-3 py-2">
                      <AccountAvatar name={account.name} className="h-10 w-10" />
                      <div className="min-w-0">
                        <p className="truncate text-body-sm font-semibold">{account.name}</p>
                        <p className="text-meta text-ink-muted">{detail}</p>
                      </div>
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/profile" className="min-h-11 gap-3 text-body-sm">
                        <UserRound className="text-ink-muted" aria-hidden="true" />
                        {t("account.profile")}
                      </Link>
                    </DropdownMenuItem>
                    {account.hasCare && (
                      <DropdownMenuItem asChild>
                        <a href="/cuidado" className="min-h-11 gap-3 text-body-sm">
                          <Heart className="text-ink-muted" aria-hidden="true" />
                          {t("account.care")}
                        </a>
                      </DropdownMenuItem>
                    )}
                    {account.isAdmin && (
                      <DropdownMenuItem asChild>
                        <Link href="/admin" className="min-h-11 gap-3 text-body-sm text-brand-ink">
                          <ShieldCheck aria-hidden="true" />
                          {t("account.admin")}
                        </Link>
                      </DropdownMenuItem>
                    )}
                    {install.mode !== "none" && (
                      <DropdownMenuItem onSelect={install.start} className="min-h-11 gap-3 text-body-sm">
                        <Download className="text-ink-muted" aria-hidden="true" />
                        {t("account.install")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <LogoutForm>
                      <DropdownMenuItem asChild>
                        <button type="submit" className="min-h-11 w-full gap-3 text-body-sm">
                          <LogOut className="text-ink-muted" aria-hidden="true" />
                          {t("account.signOut")}
                        </button>
                      </DropdownMenuItem>
                    </LogoutForm>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </header>
          <main id="contenido" tabIndex={-1} className="app-main min-w-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-0">
            {children}
            <p className="app-disclaimer mx-auto max-w-page px-4 pb-[calc(var(--voice-footer-height,0px)+1.5rem)] pt-8 text-meta text-ink-subtle sm:px-6">
              {t("disclaimer")}
            </p>
          </main>
          <nav
            aria-label={t("nav.mainMobile")}
            className="app-bottom-nav fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface px-1 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
            style={{ gridTemplateColumns: `repeat(${mobile.length + 1}, minmax(0, 1fr))` }}
          >
            {mobile.map(({ href, key, icon: Icon }) => (
              <BottomItem key={href} href={href} label={t(`nav.${key}`)} icon={Icon} active={isActive(pathname, href)} />
            ))}
            <BottomItem label={t("nav.more")} icon={MoreHorizontal} active={moreActive || moreOpen} expanded={moreOpen} onClick={() => setMoreOpen(true)} />
          </nav>
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetContent
              side="bottom"
              overlayClassName="lg:hidden"
              className="rounded-t-[20px] border-line bg-surface px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 shadow-overlay lg:hidden"
            >
              <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line-strong" aria-hidden="true" />
              <div className="flex items-center gap-3 py-3 pl-3 pr-12">
                <AccountAvatar name={account.name} className="h-11 w-11" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-body font-semibold">{account.name}</SheetTitle>
                  <SheetDescription className="text-meta text-ink-muted">{detail}</SheetDescription>
                </div>
              </div>
              <div className="h-px bg-line" />
              <div className="py-1">
                {inMore.map(({ href, key, icon: Icon }) => (
                  <MoreItem key={href} href={href} icon={Icon} label={t(`nav.${key}`)} current={isActive(pathname, href)} onNavigate={() => setMoreOpen(false)} />
                ))}
                <MoreItem href="/profile" icon={UserRound} label={t("account.profile")} current={pathname.startsWith("/profile")} onNavigate={() => setMoreOpen(false)} />
                {account.hasCare && <MoreItem href="/cuidado" icon={Heart} label={t("account.care")} fullReload />}
                {account.isAdmin && <MoreItem href="/admin" icon={ShieldCheck} label={t("account.admin")} onNavigate={() => setMoreOpen(false)} />}
                {install.mode !== "none" && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false)
                      install.start()
                    }}
                    className="flex min-h-14 w-full items-center gap-3 rounded-control px-3 text-left text-body hover:bg-surface-muted"
                  >
                    <Download className="h-[1.125rem] w-[1.125rem] text-ink-muted" aria-hidden="true" />
                    {t("account.install")}
                  </button>
                )}
              </div>
              <div className="h-px bg-line" />
              <LogoutForm>
                <button type="submit" className="flex min-h-14 w-full items-center gap-3 rounded-control px-3 text-left text-body hover:bg-surface-muted">
                  <LogOut className="h-[1.125rem] w-[1.125rem] text-ink-muted" aria-hidden="true" />
                  {t("account.signOut")}
                </button>
              </LogoutForm>
              <p className="px-3 pt-2 text-meta text-ink-subtle">{t("disclaimer")}</p>
            </SheetContent>
          </Sheet>
          <InstallIosDialog name="BataGris" open={install.iosOpen} onOpenChange={install.setIosOpen} returnFocus={installReturn} />
        </div>
      </NewConsultationProvider>
    </ListMemoryProvider>
  )
}

function BottomItem({
  href,
  label,
  icon: Icon,
  active,
  expanded,
  onClick,
}: {
  href?: string
  label: string
  icon: LucideIcon
  active: boolean
  expanded?: boolean
  onClick?: () => void
}) {
  const className = cn(
    "flex min-h-14 flex-col items-center justify-center gap-1 rounded-control text-meta",
    active ? "font-semibold text-brand-ink" : "text-ink-muted",
  )
  const content = (
    <>
      <span className={cn("grid h-8 w-14 place-items-center rounded-full", active && "bg-brand-tint")}>
        <Icon className="h-[1.125rem] w-[1.125rem]" aria-hidden="true" />
      </span>
      {label}
    </>
  )
  return href ? (
    <Link href={href} aria-current={active ? "page" : undefined} className={className}>
      {content}
    </Link>
  ) : (
    // El botón «Más» recibe el foco al cerrar los pasos de instalación en iPhone (installReturn).
    <button type="button" aria-haspopup="dialog" aria-expanded={expanded} onClick={onClick} className={className} data-install-return="">
      {content}
    </button>
  )
}

function MoreItem({
  href,
  icon: Icon,
  label,
  current,
  fullReload,
  onNavigate,
}: {
  href: string
  icon: LucideIcon
  label: string
  current?: boolean
  fullReload?: boolean
  onNavigate?: () => void
}) {
  const className = cn(
    "flex min-h-14 items-center gap-3 rounded-control px-3 text-body hover:bg-surface-muted",
    current && "font-semibold text-brand-ink",
  )
  const content = (
    <>
      <Icon className={cn("h-[1.125rem] w-[1.125rem]", !current && "text-ink-muted")} aria-hidden="true" />
      <span className="min-w-0 flex-1">{label}</span>
    </>
  )
  return fullReload ? (
    <a href={href} className={className}>
      {content}
    </a>
  ) : (
    <Link href={href} aria-current={current ? "page" : undefined} className={className} onClick={onNavigate}>
      {content}
    </Link>
  )
}
