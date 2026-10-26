"use client"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { CareAssistanceProvider, CareAssistanceSettings } from "../assistance-provider"
import { CareSummariesPanel } from "../summaries-panel"
import { Info } from "lucide-react"
import { Note, PageHead, ScreenBody } from "./ui"
import { circleBase } from "./hub"
import { esPersonal, lugarDe } from "@/lib/care/personal"

// Resumen para el médico (mockup 19) en su pantalla: período, qué incluir y compartir (CU-04).
export function ResumenScreen({ patient, enabled, onDenied }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody>
        <PageHead title="Resumen para el médico" sub={`${patient.name} · ${lugarDe(patient)}`} back={{ href: `${circleBase(patient)}/diario`, label: "Diario" }} />
        {esPersonal(patient) ? (
          <Note icon={Info}>El resumen para el médico se comparte con su hospital, y {patient.name} no tiene un hospital vinculado en Bata Gris. En el Diario podés copiar o compartir lo registrado.</Note>
        ) : (
          <CareSummariesPanel patient={patient} enabled={enabled} onDenied={onDenied} />
        )}
        <CareAssistanceSettings />
      </ScreenBody>
    </CareAssistanceProvider>
  )
}
