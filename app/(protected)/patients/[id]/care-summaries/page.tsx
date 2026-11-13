import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import { clinicalSession } from "@/lib/clinical/server"
import { z } from "zod"
import { MedicalCareSummaries } from "@/components/care/medical-summaries"
import { patientDocument } from "@/lib/ui-patient"
import "@/components/care/summary.css"
export const dynamic = "force-dynamic"
export default async function CareSummariesPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const auth = await clinicalSession(id)
  if (auth.response) notFound()
  const { data, error } = await auth.client
    .from("patients")
    .select("id,full_name,dni,document_type,document_country")
    .eq("id", id)
    .maybeSingle()
  if (error || !data) notFound()
  const [t, tPatients, locale] = await Promise.all([getTranslations("careSummaries.medical"), getTranslations("patients"), getLocale()])
  const name = data.full_name || t("unnamedPatient")
  // El layout ya aporta el único <main> de la página (OBS-11).
  return (
    <div className="mx-auto max-w-reading space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="space-y-3">
        <Link href={`/patients/${id}`} className="inline-flex min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {name}
        </Link>
        <div className="space-y-1">
          <h1 className="text-title-sm sm:text-title">{t("pageTitle")}</h1>
          <p className="text-body tabular-nums text-ink-muted">
            {t("pageSubtitle", { name, document: patientDocument(data, { t: tPatients, locale }) })}
          </p>
        </div>
      </header>
      <MedicalCareSummaries key={id} patientId={id} />
    </div>
  )
}
