"use client"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { LOCALES, LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type AppLocale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

// Cada idioma se nombra en su propio idioma, para que lo encuentre quien no entiende el actual.
// i18n-ignore: cada idioma se nombra en su propio idioma, igual en las dos interfaces
const NAMES: Record<AppLocale, string> = { "es-AR": "Español", "en-US": "English" }
const SHORT: Record<AppLocale, string> = { "es-AR": "es", "en-US": "en" }

// El selector queda oculto hasta el lanzamiento (NEXT_PUBLIC_I18N_SELECTOR=1); el inglés se prueba con la cookie.
export const languageSelectorEnabled = process.env.NEXT_PUBLIC_I18N_SELECTOR === "1"

/**
 * Selector de idioma de la interfaz (ADR-042). Con sesión guarda la preferencia de la cuenta (sigue a la persona en
 * cualquier equipo); sin sesión solo recuerda el idioma en este navegador. Después vuelve a pedir la pantalla.
 */
export function LanguageSwitcher({
  signedIn,
  className,
  tone = "neutral",
}: {
  signedIn: boolean
  className?: string
  tone?: "neutral" | "care" | "web"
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
    <div className={cn("space-y-2", className)}>
      <div role="group" aria-label={t("label")} className="inline-flex gap-1 rounded-full border border-current/20 p-1">
        {LOCALES.map((locale) => (
          <button
            key={locale}
            type="button"
            lang={locale}
            aria-pressed={locale === current}
            disabled={pending}
            onClick={() => choose(locale)}
            className={cn(
              "min-h-11 min-w-11 rounded-full px-4 text-[0.9375rem] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
              locale === current
                ? tone === "care"
                  ? "bg-care-purple-ink text-white"
                  : tone === "web"
                    ? "bg-white text-[#1A0C2A]"
                    : "bg-foreground text-background"
                : "hover:bg-current/10",
            )}
          >
            <span className="sr-only">{SHORT[locale]} </span>
            {NAMES[locale]}
          </button>
        ))}
      </div>
      {pending && <p className="text-meta" role="status">{t("saving")}</p>}
      {error && (
        <p className="text-meta" role="alert">
          {t("errors.save")}
        </p>
      )}
    </div>
  )
}
