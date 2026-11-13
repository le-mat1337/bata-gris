import { getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { careNoticeReturn } from "@/lib/care/contracts"
import { CarePortalPage } from "@/components/care/portal-page"
import { PortalNotice } from "@/components/care/frame/pieces"
export async function generateMetadata() {
  const t = await getTranslations("careReminders.page")
  return { title: t("title") }
}
export default async function ReminderPage({params}:{params:Promise<{noticeId:string}>}) {
  const {noticeId}=await params
  const t=await getTranslations("careReminders.page")
  if(!careNoticeReturn(`/cuidado/avisos/${noticeId}`))return <PortalNotice title={t("unavailableTitle")}>{t("linkUnavailable")}</PortalNotice>
  const client=await createClient(),{data,error}=await client.rpc("care_reminder_open",{p_id:noticeId})
  if(error||!data)return <PortalNotice title={t("unavailableTitle")}>{error?t("checkError"):t("notForAccount")}</PortalNotice>
  return <CarePortalPage circleId={data.patient.circleId} noticeId={noticeId}/>
}
