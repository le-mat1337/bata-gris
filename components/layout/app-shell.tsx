"use client"

import { ListMemoryProvider } from "@/components/patients/list-memory"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { BarChart3, ClipboardList, Home, LogOut, UserRound, ShieldCheck } from "lucide-react"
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
  { href: "/", label: "Inicio", icon: Home },
  { href: "/patients", label: "Pacientes", icon: UserRound },
  { href: "/consultations", label: "Consultas", icon: ClipboardList },
  { href: "/metrics", label: "Métricas", icon: BarChart3 },
]

export function AppShell({
  children,
  doctor,
  isAdmin,
}: {
  children: React.ReactNode
  doctor: { name: string; license_number: string }
  isAdmin: boolean
}) {
  const pathname = usePathname()
  const inConsultation = pathname.startsWith("/consultations/")
  const navigation = destinations.map(({ href, label, icon: Icon }) => {
    const active = href === "/" ? pathname === href : pathname.startsWith(href)
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-h-12 min-w-0 items-center justify-center gap-1 rounded-lg px-1 md:px-3 py-2 text-xs sm:text-sm font-medium flex-col md:flex-row md:justify-start",
          active ? "bg-accent text-primary" : "text-muted-foreground hover:bg-muted",
        )}
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        {label}
      </Link>
    )
  })
  return (
    <ListMemoryProvider>
      <div className="min-h-dvh">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:p-4"
        >
          Saltar al contenido
        </a>
        <header className="border-b bg-card px-4 pt-[env(safe-area-inset-top)]">
          <div className="flex min-h-16 items-center justify-between gap-3">
            <BrandMark size="sm" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <UserRound aria-hidden="true" />
                  Mi cuenta
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-w-[calc(100vw-2rem)] w-72">
                <DropdownMenuLabel className="break-words">
                  {doctor.name}
                  <span className="block font-normal text-muted-foreground">
                    Matrícula: {doctor.license_number}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/profile" className="min-h-11">
                    Mi perfil
                  </Link>
                </DropdownMenuItem>
                {isAdmin && (
                  <DropdownMenuItem asChild>
                    <Link href="/admin" className="min-h-11">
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
        <div className="md:grid md:grid-cols-[12rem_minmax(0,1fr)]">
          <aside className="hidden border-r bg-card p-4 md:block">
            <nav aria-label="Principal" className="sticky top-4 space-y-2">
              {navigation}
            </nav>
          </aside>
          <main
            id="contenido"
            tabIndex={-1}
            className={cn(
              "min-w-0",
              !inConsultation && "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0",
            )}
          >
            {children}
            <p className="mx-auto max-w-5xl px-4 py-6 text-sm text-muted-foreground">
              Prototipo: solo casos ficticios. Toda salida de IA es orientativa y requiere validación médica.
            </p>
          </main>
        </div>
        {!inConsultation && (
          <nav
            aria-label="Principal móvil"
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t bg-card px-2 pt-2 pb-[calc(.5rem+env(safe-area-inset-bottom))] md:hidden"
          >
            {navigation}
          </nav>
        )}
      </div>
    </ListMemoryProvider>
  )
}
