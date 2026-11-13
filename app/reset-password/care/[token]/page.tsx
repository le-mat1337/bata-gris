import type { Viewport } from "next"
import { createAdminClient } from "@/lib/supabase/admin"
import { hashInviteToken } from "@/lib/admin/tokens"
import { careTokenSchema } from "@/lib/care/contracts"
import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { CircleAlert, Link2Off } from "lucide-react"
import { CareAccessFrame, CareAccessPage } from "@/components/care/access-frame"
import { AccessNotice } from "@/components/care/frame/pieces"
import { CarePasswordForm } from "@/components/care/password-form"
import { resetCarePassword } from "./actions"
export const dynamic = "force-dynamic"
export async function generateMetadata() {
  const t = await getTranslations("careAccess.meta")
  return { title: { absolute: t("reset") }, referrer: "no-referrer" as const }
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }
export default async function CareResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const t = await getTranslations("careAccess")
  const { data, error } = careTokenSchema.safeParse(token).success
    ? await createAdminClient().rpc("care_reset_info", {
        p_hash: hashInviteToken(token),
      })
    : { data: null, error: null }
  if (error)
    return (
      <CareAccessPage>
        <AccessNotice icon={<CircleAlert className="h-8 w-8" />} tone="danger" title={t("link.checkError")} actions={<a className="cuidado-btn w-full" href={`/reset-password/care/${token}`}>{t("link.retry")}</a>}>
          <p className="text-care-muted">{t("link.retryLater")}</p>
        </AccessNotice>
      </CareAccessPage>
    )
  if (!data)
    return (
      <CareAccessPage>
        <AccessNotice icon={<Link2Off className="h-8 w-8" />} tone="danger" title={t("link.unavailable")} actions={<Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">{t("link.goToLogin")}</Link>}>
          <p className="text-care-muted">{t("reset.askNew")}</p>
          <p className="text-[0.9375rem] text-care-muted">{t("link.unavailableHelp")}</p>
        </AccessNotice>
      </CareAccessPage>
    )
  return (
    <CareAccessFrame title={t("reset.title")} description={t("reset.description")}>
      <p className="rounded-2xl bg-care-bg2 p-4 text-[0.9375rem] text-care-muted">{t("reset.note")}</p>
      <CarePasswordForm mode="reset" action={resetCarePassword.bind(null, token)} />
    </CareAccessFrame>
  )
}
