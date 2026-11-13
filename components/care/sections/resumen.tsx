"use client"
import { useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { CareAssistanceProvider, CareAssistanceSettings } from "../assistance-provider"
import { CareSummariesPanel } from "../summaries-panel"
import { Info } from "lucide-react"
import { Note, PageHead, ScreenBody } from "./ui"
import { circleBase } from "./hub"
import { esPersonal, lugarDe } from "@/lib/care/personal"

// Resumen para el médico (mockup 19) en su pantalla: período, qué incluir y compartir (CU-04).
export function ResumenScreen({ patient, enabled, onDenied }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
  const t = useTranslations("careSummaries.resumen")
  const tw = useTranslations("careWellbeing")
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody>
        <PageHead title={t("title")} sub={`${patient.name} · ${lugarDe(patient, tw)}`} back={{ href: `${circleBase(patient)}/diario`, label: t("back") }} />
        {esPersonal(patient) ? (
          <Note icon={Info}>{t("noHospital", { name: patient.name })}</Note>
        ) : (
          <CareSummariesPanel patient={patient} enabled={enabled} onDenied={onDenied} />
        )}
        <CareAssistanceSettings />
      </ScreenBody>
    </CareAssistanceProvider>
  )
}
