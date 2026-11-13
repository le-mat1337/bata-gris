import Link from "next/link"
import { Link2Off } from "lucide-react"
import { getTranslations } from "next-intl/server"
import { AuthCard } from "./auth-card"

/** Invitación o restablecimiento que ya no sirve: qué hacer después, sin revelar el motivo. */
export async function InvalidLink({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("auth.invalidLink")
  return (
    <AuthCard>
      <div className="space-y-5">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-surface-muted text-ink-muted">
          <Link2Off className="size-[1.125rem]" aria-hidden="true" />
        </span>
        <div className="space-y-2">
          <h1 className="text-title-sm">{t("title")}</h1>
          <p className="text-body text-ink-muted">{children}</p>
        </div>
        <Link
          href="/login"
          className="ui-button button-solid tone-brand inline-flex min-h-12 w-full items-center justify-center rounded-control px-4 text-body font-semibold"
        >
          {t("goToSignIn")}
        </Link>
      </div>
    </AuthCard>
  )
}
