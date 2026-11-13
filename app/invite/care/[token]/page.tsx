import type { Viewport } from "next"
import { createClient } from "@/lib/supabase/server"
import { careInvitation, maskCareEmail } from "@/lib/care/invitations"
import Link from "next/link"
import { CircleAlert, Link2Off, Mail } from "lucide-react"
import { CareAccessFrame, CareAccessPage } from "@/components/care/access-frame"
import { AccessNotice, CareAlert } from "@/components/care/frame/pieces"
import { CareAcceptForm, CarePasswordForm } from "@/components/care/password-form"
import { createCareAccount, acceptCareAccount } from "./actions"
import { getTranslations } from "next-intl/server"
export const dynamic = "force-dynamic"
export async function generateMetadata() {
  const t = await getTranslations("careAccess.meta")
  return { title: { absolute: t("invite") }, referrer: "no-referrer" as const }
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }
export default async function CareInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const tBrand = await getTranslations("common.brand")
  const t = await getTranslations("careAccess")
  let invitation
  try {
    invitation = await careInvitation(token)
  } catch {
    return (
      <CareAccessPage>
        <AccessNotice icon={<CircleAlert className="h-8 w-8" />} tone="danger" title={t("link.checkError")} actions={<a className="cuidado-btn w-full" href={`/invite/care/${token}`}>{t("link.retry")}</a>}>
          <p className="text-care-muted">{t("link.retryLater")}</p>
        </AccessNotice>
      </CareAccessPage>
    )
  }
  if (!invitation)
    return (
      <CareAccessPage>
        <AccessNotice icon={<Link2Off className="h-8 w-8" />} tone="danger" title={t("link.unavailable")} actions={<Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">{t("link.goToLogin")}</Link>}>
          <p className="text-care-muted">{t("invite.askInviter")}</p>
          <p className="text-[0.9375rem] text-care-muted">{t("link.unavailableHelp")}</p>
        </AccessNotice>
      </CareAccessPage>
    )
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  const next = `/invite/care/${token}`
  const matching = user?.email?.trim().toLowerCase() === invitation.email
  const summary = (
    <div className="flex items-center gap-3 rounded-2xl bg-care-purple-soft p-4">
      <Mail className="h-5 w-5 shrink-0 text-care-purple-ink" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">{t("invite.for", { email: maskCareEmail(invitation.email) })}</p>
        <p className="text-[0.9375rem] text-care-muted">{user ? t("invite.currentSession", { email: user.email ?? "" }) : t("invite.accountFromInvite")}</p>
      </div>
    </div>
  )
  return (
    <CareAccessFrame title={user ? t("invite.yourInvitation") : t("invite.createAccount")} description={t("invite.description")} back="/login/cuidado">
      {summary}
      {user ? (
        <>
          {matching ? <CareAcceptForm action={acceptCareAccount.bind(null, token)} /> : <CareAlert>{t("invite.otherAccount")}</CareAlert>}
          <form action="/logout" method="post">
            <input type="hidden" name="next" value={next} />
            <button className="cuidado-btn-outline w-full">{t("invite.signOutAndReturn")}</button>
          </form>
        </>
      ) : (
        <>
          {invitation.status === "pending" && <p className="text-[0.9375rem] text-care-muted">{tBrand("pilotNotice")}</p>}
          {invitation.status === "pending" && <CarePasswordForm mode="signup" action={createCareAccount.bind(null, token)} />}
          {invitation.status === "accepted" && <CareAlert tone="info" role="status">{t("invite.accepted")}</CareAlert>}
          <p className="text-center text-[0.9375rem]">
            {t.rich("invite.haveAccount", {
              link: (c) => (
                <Link className="cuidado-link inline-flex min-h-11 items-center" href={`/login?care=1&next=${encodeURIComponent(next)}`}>
                  {c}
                </Link>
              ),
            })}
          </p>
          <p className="text-center text-[0.9375rem]">
            <Link className="cuidado-link inline-flex min-h-11 items-center" href="/login/recuperar?care=1">
              {t("link.forgot")}
            </Link>
          </p>
        </>
      )}
    </CareAccessFrame>
  )
}
