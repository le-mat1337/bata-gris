/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"

import { ListMemoryProvider } from "@/components/patients/list-memory"
import { NewConsultationProvider } from "@/components/consultations/new-consultation-dialog"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  BarChart3,
  ClipboardList,
  Home,
  LogOut,
  UserRound,
  ShieldCheck,
  CalendarDays,
} from "lucide-react"
import { BrandMark } from "@/components/layout/brand-mark"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

const destinations = [
  { href: "/", label: "Inicio", tone: "tone-home", icon: Home },
  { href: "/schedule", label: "Agenda", tone: "tone-home", icon: CalendarDays },
  {
    href: "/patients",
    label: "Pacientes",
    tone: "tone-patient",
    icon: UserRound,
  },
  {
    href: "/consultations",
    label: "Consultas",
    tone: "tone-brand",
    icon: ClipboardList,
  },
  {
    href: "/metrics",
    label: "Métricas",
    tone: "tone-analysis",
    icon: BarChart3,
  },
]

export function AppShell({
  children,
  doctor,
  isAdmin,
  role = "doctor",
  hospitalName,
  hasCare = false,
}: {
  children: React.ReactNode
  doctor: { name: string; license_number: string }
  isAdmin: boolean
  role?: "doctor" | "secretary"
  hospitalName?: string
  hasCare?: boolean
}) {
  const pathname = usePathname()
  const inConsultation = pathname.startsWith("/consultations/")
  const visibleDestinations =
    role === "secretary"
      ? destinations.filter((d) => ["/schedule", "/patients"].includes(d.href))
      : destinations
  const navigation = visibleDestinations.map(({ href, label, tone, icon: Icon }) => {
    const active = href === "/" ? pathname === href : pathname.startsWith(href)
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "app-navigation flex min-h-12 min-w-0 items-center justify-center gap-1 rounded-lg md:rounded-lg md:border-b-2 md:border-transparent px-1 md:px-3 py-2 text-xs sm:text-sm font-medium flex-col md:flex-row md:justify-start",
          tone,
          active && "md:!border-current",
        )}
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        {label}
      </Link>
    )
  })
  return (
    <ListMemoryProvider>
      <NewConsultationProvider>
        <div className="min-h-dvh">
          <a
            href="#contenido"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:p-4"
          >
            Saltar al contenido
          </a>
          <header className="shrink-0 border-b bg-card px-4 pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex max-w-[1440px] min-h-16 items-center justify-between gap-3">
              <BrandMark size="md" className="md:[&>span:last-child]:text-2xl" />
              <nav aria-label="Principal" className="hidden md:flex md:mr-auto md:ml-6 md:gap-1">
                {navigation}
              </nav>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" tone="account">
                    <UserRound aria-hidden="true" />
                    Mi cuenta
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-w-[calc(100vw-2rem)] w-72">
                  <DropdownMenuLabel className="break-words">
                    {doctor.name}
                    <span className="block font-normal text-muted-foreground">
                      {role === "doctor" ? `Matrícula: ${doctor.license_number}` : "Secretaría"}
                      <span className="block">{hospitalName}</span>
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {hasCare && (
                    <DropdownMenuItem asChild>
                      <a href="/cuidado" className="min-h-11">
                        Mi cuidado
                      </a>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link href="/profile" className="min-h-11">
                      Mi perfil
                    </Link>
                  </DropdownMenuItem>
                  {isAdmin && (
                    <DropdownMenuItem asChild>
                      <Link href="/admin" className="min-h-11 text-brand-ink">
                        <ShieldCheck className="mr-2 h-4 w-4" />
                        Administración
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <form action="/logout" method="post">
                    <DropdownMenuItem asChild>
                      <button type="submit" className="min-h-11 w-full">
                        <LogOut className="mr-2 h-4 w-4" />
                        Salir
                      </button>
                    </DropdownMenuItem>
                  </form>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <div>
            <main
              id="contenido"
              tabIndex={-1}
              className={cn(
                "min-w-0",
                !inConsultation && "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0",
              )}
            >
              {children}
              <p
                className={cn(
                  "mx-auto max-w-5xl px-4 text-muted-foreground",
                  inConsultation ? "shrink-0 py-1 text-[11px] leading-snug" : "py-6 text-sm",
                )}
              >
                Prototipo: solo casos ficticios. Toda salida de IA es orientativa y requiere
                validación médica.
              </p>
            </main>
          </div>
          {!inConsultation && (
            <nav
              aria-label="Principal móvil"
              className="fixed inset-x-0 bottom-0 z-30 grid grid-flow-col auto-cols-fr gap-1 border-t bg-card px-2 pt-2 pb-[calc(.5rem+env(safe-area-inset-bottom))] md:hidden"
            >
              {navigation}
            </nav>
          )}
        </div>
      </NewConsultationProvider>
    </ListMemoryProvider>
  )
}
