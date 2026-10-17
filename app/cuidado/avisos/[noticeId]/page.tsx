import { createClient } from "@/lib/supabase/server"
import { careNoticeReturn } from "@/lib/care/contracts"
import { CarePortalPage } from "@/components/care/portal-page"
import { CareAccessFrame } from "@/components/care/access-frame"
export default async function ReminderPage({params}:{params:Promise<{noticeId:string}>}) {
  const {noticeId}=await params
  if(!careNoticeReturn(`/cuidado/avisos/${noticeId}`))return <CareAccessFrame title="Aviso no disponible" description="Este enlace no está disponible." back="/cuidado">{null}</CareAccessFrame>
  const client=await createClient(),{data,error}=await client.rpc("care_reminder_open",{p_id:noticeId})
  if(error||!data)return <CareAccessFrame title="Aviso no disponible" description={error?"No pudimos comprobar el aviso. Reintentá con conexión.":"Este aviso no está disponible para tu cuenta o tu acceso cambió."} back="/cuidado">{null}</CareAccessFrame>
  return <CarePortalPage circleId={data.patient.circleId} noticeId={noticeId}/>
}
