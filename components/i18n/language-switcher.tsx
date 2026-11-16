"use client"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { LOCALES, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type AppLocale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

// Cada idioma se nombra en su propio idioma, para que lo encuentre quien no entiende el actual.
// i18n-ignore: cada idioma se nombra en su propio idioma, igual en las dos interfaces
const NAMES: Record<AppLocale, string> = { "es-AR": "Español", "en-US": "English" }
// i18n-ignore: siglas de los idiomas para la barra de la landing, iguales en las dos interfaces
const SHORT: Record<AppLocale, string> = { "es-AR": "ES", "en-US": "EN" }

// Selector visible desde el 13/11/2026 (pedido del usuario: poder probar el inglés en producción). Se apaga con
// NEXT_PUBLIC_I18N_SELECTOR=0 en Vercel. La negociación por el navegador va aparte (I18N_ACCEPT_LANGUAGE, lib/i18n/config.ts).
export const languageSelectorEnabled = process.env.NEXT_PUBLIC_I18N_SELECTOR !== "0"

/**
 * Selector de idioma de la interfaz (ADR-042). Con sesión guarda la preferencia de la cuenta (sigue a la persona en
 * cualquier equipo); sin sesión solo recuerda el idioma en este navegador. Después vuelve a pedir la pantalla.
 */
export function LanguageSwitcher({
  signedIn,
  className,
  tone = "neutral",
  compact = false,
}: {
  signedIn: boolean
  className?: string
  tone?: "neutral" | "care" | "web"
  /** Siglas en vez de nombres, para la barra de la landing: el nombre completo queda como etiqueta accesible. */
  compact?: boolean
}) {
  const t = useTranslations("common.language")
  const current = useLocale()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState(false)
  if (!languageSelectorEnabled) return null

  const choose = (locale: AppLocale) => {
    if (locale === current || pending) return
    setError(false)
    startTransition(async () => {
      if (signedIn) {
        const response = await fetch("/api/account/locale", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locale }),
          cache: "no-store",
        }).catch(() => null)
        if (!response?.ok) {
          setError(true)
          return
        }
      } else {
        document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`
      }
      router.refresh()
    })
  }

  return (
    <div className={cn(!compact && "space-y-2", className)}>
      <div role="group" aria-label={t("label")} className={cn("inline-flex rounded-full border border-current/20", compact ? "gap-0.5 p-0.5" : "gap-1 p-1")}>
        {LOCALES.map((locale) => (
          <button
            key={locale}
            type="button"
            lang={locale}
            aria-pressed={locale === current}
            aria-label={compact ? NAMES[locale] : undefined}
            disabled={pending}
            onClick={() => choose(locale)}
            className={cn(
              "rounded-full font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
              compact ? "min-h-9 min-w-9 px-2 text-[0.8125rem]" : "min-h-11 min-w-11 px-4 text-[0.9375rem]",
              locale === current
                ? tone === "care"
                  ? "bg-care-purple-ink text-white"
                  : tone === "web"
                    ? "bg-white text-[#1A0C2A]"
                    : "bg-foreground text-background"
                : "hover:bg-current/10",
            )}
          >
            {compact ? SHORT[locale] : NAMES[locale]}
          </button>
        ))}
      </div>
      {pending && <p className={compact ? "sr-only" : "text-meta"} role="status">{t("saving")}</p>}
      {error && (
        <p className={compact ? "sr-only" : "text-meta"} role="alert">
          {t("errors.save")}
        </p>
      )}
    </div>
  )
}

/** Tarjeta «Idioma» para los perfiles: título, ayuda y el selector. No se muestra mientras el selector esté oculto. */
export function LanguageSection({ tone = "neutral", className }: { tone?: "neutral" | "care"; className?: string }) {
  const t = useTranslations("common.language")
  if (!languageSelectorEnabled) return null
  return (
    <section aria-labelledby="perfil-idioma" className={className}>
      <h2 id="perfil-idioma" className={tone === "care" ? "text-[1.0625rem] font-semibold" : "text-block"}>
        {t("label")}
      </h2>
      <p className={tone === "care" ? "text-[0.9375rem] text-care-muted" : "text-body-sm text-ink-muted"}>{t("hint")}</p>
      <LanguageSwitcher signedIn tone={tone} />
    </section>
  )
}
