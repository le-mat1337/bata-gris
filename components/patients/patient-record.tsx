"use client"
import { useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { ArrowLeft, ArrowRight, Copy, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useDeviceCalendar } from "@/components/home/use-device-calendar"
import { countryName } from "@/lib/patients/countries"
import { patientAge } from "@/lib/patients/directory"
import type { PatientDetails } from "@/lib/patients/details"
import { dayInWords, patientDocument } from "@/lib/ui-patient"
import type { BackTarget } from "@/lib/ui-back"
import { ClinicalHistory } from "./clinical-history"
import { PatientAvatar } from "./patient-avatar"
import { addressLine, contactText, PatientDataModal } from "./patient-data-modal"
import { isCoverageStatus, isGender } from "./patient-form"
import { StartPatientConsultation } from "./start-consultation"
import { usePatientText } from "./use-patient-text"

const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>

function Block({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  const t = useTranslations("patients.shared")
  return (
    <div className="space-y-2">
      <h3 className="text-meta uppercase tracking-wide text-ink-muted">{title}</h3>
      <dl className="grid grid-cols-[7.5rem_1fr] gap-x-4 gap-y-2 text-body-sm">
        {rows.map(([label, content]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words font-medium">{content || t("notRecorded")}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Ficha del paciente (mockup 06): historial a la izquierda, datos y resúmenes del cuidado a la derecha. */
export function PatientRecordView({ patient: initial, back }: { patient: PatientDetails; back: BackTarget }) {
  const text = usePatientText()
  const { t, locale } = text
  const calendar = useDeviceCalendar()
  const [patient, setPatient] = useState(initial)
  const [editing, setEditing] = useState(false)
  const [starting, setStarting] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const day = calendar?.day ?? new Date().toISOString().slice(0, 10)
  const name = patient.full_name || t("record.unnamed")
  const address = addressLine(patient, locale)
  const coverageStatus = isCoverageStatus(patient.coverage_status) ? patient.coverage_status : "unknown"
  const edit = (event: React.MouseEvent<HTMLElement>) => {
    opener.current = event.currentTarget
    setEditing(true)
  }
  return (
    <div className="mx-auto max-w-page space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {editing && (
        <PatientDataModal
          id={patient.id}
          mode="edit"
          day={day}
          onClose={() => setEditing(false)}
          onSaved={(p) => setPatient((current) => ({ ...current, ...p }))}
          returnFocus={() => opener.current?.focus()}
        />
      )}
      <header className="space-y-3">
        <Link href={back.href} className="inline-flex min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {back.label}
        </Link>
        <div className="flex flex-wrap items-center gap-4">
          <PatientAvatar name={patient.full_name} size="lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="break-words text-title-sm sm:text-title">{name}</h1>
            <p className="text-body tabular-nums text-ink-muted" suppressHydrationWarning>
              {patientAge(patient, day, t)} · {patientDocument(patient, text)}
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button variant="outline" className="flex-1 sm:flex-none" disabled={starting} onClick={edit}>
              <Pencil aria-hidden="true" />
              {t("shared.editDetails")}
            </Button>
            <StartPatientConsultation patientId={patient.id} className="flex-1 sm:flex-none" onPendingChange={setStarting} />
          </div>
        </div>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <ClinicalHistory patientId={patient.id} timeZone={calendar?.timeZone} />
        </div>
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="datos-titulo" className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <h2 id="datos-titulo" className="text-section">{t("shared.patientDetails")}</h2>
              <Button variant="ghost" tone="brand" className="-mr-3 -mt-2" disabled={starting} onClick={edit}>
                <Pencil aria-hidden="true" />
                {t.rich("shared.editPatientDetails", { sr })}
              </Button>
            </div>
            <Block
              title={t("form.sections.identificacion")}
              rows={[
                [t("rows.birth"), patient.birth_date ? dayInWords(patient.birth_date, locale) : t("shared.notRecorded")],
                [t("rows.gender"), t(`gender.${isGender(patient.gender) ? patient.gender : "unknown"}`)],
                [
                  t("rows.nationality"),
                  patient.nationalities?.length
                    ? patient.nationalities.map((code) => countryName(code, locale)).join(", ")
                    : patient.nationality,
                ],
              ]}
            />
            <Block
              title={t("record.contactTitle")}
              rows={[
                [t("record.whoToContact"), contactText(patient, t)],
                [t("rows.phone"), patient.phone && <span className="tabular-nums">{patient.phone}</span>],
                [t("rows.email"), patient.email && <span className="break-all">{patient.email}</span>],
                [t("rows.address"), address],
              ]}
            />
            <Block
              title={t("form.sections.cobertura")}
              rows={[
                [t("rows.coverageStatus"), t(`coverage.status.${coverageStatus}`)],
                ...(patient.coverage_status === "with_coverage"
                  ? ([[t("record.healthPlan"), patient.coverage || t("shared.nameNotRecorded")]] as [string, ReactNode][])
                  : []),
              ]}
            />
            {patient.complementary_studies && (
              <Block title={t("form.sections.complementaria")} rows={[[t("record.studies"), patient.complementary_studies]]} />
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-meta text-ink-muted">
              <span>{t("record.recordId")}</span>
              <Button
                variant="ghost"
                className="min-h-11 px-3 text-meta"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(patient.id)
                    toast.success(t("record.copied"))
                  } catch {
                    toast.error(t("record.copyFailed"))
                  }
                }}
              >
                <Copy aria-hidden="true" />
                {t.rich("record.copy", { sr })}
              </Button>
            </div>
          </section>
          <section aria-labelledby="cuidado-titulo" className="space-y-2 rounded-card border border-line bg-surface p-5 shadow-card">
            <h2 id="cuidado-titulo" className="text-section">{t("record.careSummaries")}</h2>
            <p className="text-body-sm text-ink-muted">{t("record.careSummariesNote")}</p>
            <Link
              href={`/patients/${patient.id}/care-summaries`}
              className="inline-flex min-h-11 items-center gap-1.5 text-body-sm font-semibold text-brand-ink hover:underline"
            >
              {t("record.viewCareSummaries")}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </div>
    </div>
  )
}
