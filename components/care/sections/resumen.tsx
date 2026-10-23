"use client"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { CareAssistanceProvider, CareAssistanceSettings } from "../assistance-provider"
import { CareSummariesPanel } from "../summaries-panel"
import { PageHead, ScreenBody } from "./ui"
import { circleBase } from "./hub"

// Resumen para el médico (mockup 19) en su pantalla: período, qué incluir y compartir (CU-04).
export function ResumenScreen({ patient, enabled, onDenied }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody>
        <PageHead title="Resumen para el médico" sub={`${patient.name} · ${patient.hospitalName}`} back={{ href: `${circleBase(patient)}/diario`, label: "Diario" }} />
        <CareSummariesPanel patient={patient} enabled={enabled} onDenied={onDenied} />
        <CareAssistanceSettings />
      </ScreenBody>
    </CareAssistanceProvider>
  )
}
