import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Info } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import type { Snapshot } from "@/lib/voice/contracts"
import { PATIENT_SELECT } from "@/lib/patients/server"
import type { PatientDetails } from "@/lib/patients/details"
import { clinicalSession } from "@/lib/clinical/server"
import { VoiceWorkspace, SavedDocument } from "@/components/consultations/voice-workspace"
import { FinalReportDownload } from "@/components/consultations/final-report-download"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { patientDocument } from "@/lib/ui-patient"
import { dayText, momentText } from "@/lib/consultations/format"
import { backTarget, consultationsBack } from "@/lib/ui-back"
export default async function ConsultationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const [{ id }, { returnTo }] = await Promise.all([params, searchParams]), auth = await clinicalSession(id)
  if (auth.response) notFound()
  const tShell = await getTranslations("staffShell")
  const back = backTarget(returnTo, consultationsBack(tShell), tShell)
  const { data, error } = await auth.client.from("consultations").select(`id,patient:patients(${PATIENT_SELECT})`).eq("id", id).single()
  if (error || !data) {
    const confirmed = await auth.client.rpc("confirmed_document", { p_id: id })
    if (confirmed.error || !confirmed.data) notFound()
    const snapshot = confirmed.data as Snapshot
    const [t, tPatients, locale] = await Promise.all([getTranslations("consultations"), getTranslations("patients"), getLocale()])
    const name = snapshot.patient.full_name || t("list.unnamed")
    // Consulta de otro profesional del hospital: solo lectura, dentro de la app (mockup 09b).
    return (
      <div className="mx-auto max-w-reading space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <header className="space-y-3">
          <Link href={back.href} className="inline-flex min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline">
            <ArrowLeft aria-hidden="true" className="size-4" />
            {back.label}
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <PatientAvatar name={snapshot.patient.full_name} />
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-title-sm">{t("readOnly.title", { name })}</h1>
              <p className="text-body-sm tabular-nums text-ink-muted">
                {patientDocument({ dni: snapshot.patient.dni }, { t: tPatients, locale })}
                {snapshot.patient.birth_date
                  ? ` · ${t("selection.born", { date: dayText(locale, snapshot.patient.birth_date) })}`
                  : ""}
              </p>
            </div>
            <FinalReportDownload consultationId={id} />
          </div>
          <p className="flex items-start gap-2 rounded-control bg-surface-muted p-3 text-body-sm">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-muted" />
            {t("readOnly.confirmedBy", {
              doctor: snapshot.doctor.name,
              moment: momentText(locale, snapshot.confirmedAt),
              revision: snapshot.revision,
            })}
          </p>
        </header>
        <SavedDocument snapshot={snapshot} index page />
      </div>
    )
  }
  const raw: unknown = data.patient
  const patient = (Array.isArray(raw) ? raw[0] : raw) as PatientDetails
  return <VoiceWorkspace id={id} patient={patient} back={back} />
}
