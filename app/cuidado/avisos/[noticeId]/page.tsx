import { createClient } from "@/lib/supabase/server"
import { careNoticeReturn } from "@/lib/care/contracts"
import { CarePortalPage } from "@/components/care/portal-page"
import { PortalNotice } from "@/components/care/frame/pieces"
export const metadata = { title: "Aviso" }
export default async function ReminderPage({params}:{params:Promise<{noticeId:string}>}) {
  const {noticeId}=await params
  if(!careNoticeReturn(`/cuidado/avisos/${noticeId}`))return <PortalNotice title="Aviso no disponible">Este enlace no está disponible.</PortalNotice>
  const client=await createClient(),{data,error}=await client.rpc("care_reminder_open",{p_id:noticeId})
  if(error||!data)return <PortalNotice title="Aviso no disponible">{error?"No pudimos comprobar el aviso. Reintentá con conexión.":"Este aviso no está disponible para tu cuenta o tu acceso cambió."}</PortalNotice>
  return <CarePortalPage circleId={data.patient.circleId} noticeId={noticeId}/>
}
