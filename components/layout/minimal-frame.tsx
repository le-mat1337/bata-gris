import { CircleAlert, LogOut, UserRound } from "lucide-react"
import { BrandMark } from "@/components/layout/brand-mark"

/** Encabezado reducido para cuentas que todavía no entran a la app clínica (mockup 03). */
export function MinimalFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex min-h-16 max-w-page items-center gap-3 px-4 sm:px-6">
          <BrandMark />
          <form action="/logout" method="post" className="ml-auto">
            <button
              type="submit"
              className="inline-flex min-h-11 items-center gap-2 rounded-control px-3 text-body-sm font-semibold text-ink hover:bg-surface-muted"
            >
              <LogOut className="h-[1.125rem] w-[1.125rem]" aria-hidden="true" />
              Salir
            </button>
          </form>
        </div>
      </header>
      {children}
    </div>
  )
}

/** Cuenta sin perfil profesional habilitado: qué hacer y, si corresponde, acceso al cuidado. */
export function AccountUnavailable({ hasCare = false, unverified = false }: { hasCare?: boolean; unverified?: boolean }) {
  return (
    <MinimalFrame>
      <main id="contenido" className="mx-auto max-w-[480px] px-4 py-10">
        <div className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-card">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-muted text-ink-muted">
            {unverified ? <CircleAlert className="size-[1.125rem]" aria-hidden="true" /> : <UserRound className="size-[1.125rem]" aria-hidden="true" />}
          </span>
          <h1 className="text-title-sm">
            {unverified ? "No pudimos comprobar tu cuenta" : "Tu cuenta no tiene un perfil profesional"}
          </h1>
          <p className="text-body text-ink-muted">
            {unverified
              ? "Revisá la conexión y recargá la página. Si sigue igual, avisá a administración."
              : hasCare
                ? "Pedile a administración que te habilite. Mientras tanto podés entrar al portal de cuidado."
                : "Pedile a administración que te habilite."}
          </p>
          {hasCare && !unverified && (
            // eslint-disable-next-line @next/next/no-html-link-for-pages -- Full navigation clears state when crossing care contexts.
            <a
              href="/cuidado"
              className="ui-button button-soft tone-brand inline-flex min-h-11 items-center rounded-control px-4 text-body-sm font-semibold"
            >
              Ir al portal de cuidado
            </a>
          )}
        </div>
      </main>
    </MinimalFrame>
  )
}
