"use client"
import { useFormStatus } from "react-dom"
import { useTranslations } from "next-intl"
import { signInWithGoogle } from "@/app/(auth)/login/actions"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** Logo «G» de Google en sus cuatro colores (guía de marca: sobre fondo blanco, sin alterar). */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

function Submit({ care }: { care: boolean }) {
  const t = useTranslations("auth.google")
  const { pending } = useFormStatus()
  const label = pending ? t("opening") : t("continue")
  return care ? (
    <button type="submit" disabled={pending} aria-busy={pending || undefined} className="cuidado-btn-outline w-full justify-center">
      <GoogleMark />
      {label}
    </button>
  ) : (
    <Button type="submit" variant="outline" size="lg" className="w-full gap-3 px-4 text-body" disabled={pending} aria-busy={pending || undefined}>
      <GoogleMark />
      {label}
    </Button>
  )
}

/**
 * «Continuar con Google» (ADR-034): solo para cuentas ya invitadas, con el mismo mail. Se muestra
 * cuando el proveedor está configurado en Supabase (GOOGLE_AUTH_ENABLED=1).
 */
export function GoogleSignIn({ care = false, next = null }: { care?: boolean; next?: string | null }) {
  const t = useTranslations("auth.google")
  return (
    <div className="space-y-3">
      <div className={cn("flex items-center gap-3 text-body-sm", care ? "text-care-muted" : "text-ink-muted")}>
        <span className={cn("h-px flex-1", care ? "bg-care-line" : "bg-line")} aria-hidden="true" />
        {t("or")}
        <span className={cn("h-px flex-1", care ? "bg-care-line" : "bg-line")} aria-hidden="true" />
      </div>
      <form action={signInWithGoogle}>
        {care && <input type="hidden" name="care" value="1" />}
        {next && <input type="hidden" name="next" value={next} />}
        <Submit care={care} />
      </form>
    </div>
  )
}
