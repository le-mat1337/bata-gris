import { getLocale, getTranslations } from "next-intl/server"
import { requireAdmin } from "@/lib/admin/auth"
import { createClient } from "@/lib/supabase/server"
import { relativeMoment } from "@/lib/ui-patient"
import { AdminPage } from "@/components/admin/admin-page"
import { WebConsultas, type WebConsulta } from "@/components/admin/web-consultas"
export const dynamic = "force-dynamic"

type Item = { id: string; perfil: WebConsulta["perfil"]; nombre: string; contacto: string; datos: Record<string, string>; mensaje: string | null; at: string }

/** Administración · Web (fase B, ADR-036): consultas del formulario de la landing que todavía nadie marcó como vistas. */
export default async function WebAdministration() {
  await requireAdmin()
  const { data, error } = await (await createClient()).rpc("web_consultas_list")
  const lista = !error && (data as { status?: number })?.status === 200 ? ((data as { items: Item[] }).items ?? []) : null
  // El momento relativo se calcula en el servidor, como en Cuidado, para no desfasar la hidratación.
  const [t, locale] = await Promise.all([getTranslations("patients"), getLocale()])
  const now = new Date()
  const consultas = lista?.map((i) => ({ ...i, when: relativeMoment(i.at, now, { t, locale }) })) ?? null
  return (
    <AdminPage section="web">
      <WebConsultas consultas={consultas} />
    </AdminPage>
  )
}
