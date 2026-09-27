"use client"
import { NewConsultationFlow } from "./new-consultation-flow"
export function ClinicalAnalysisPanel({
  consultationId,
  contextEnabled = false,
  summary = "",
  summaryVersion = null,
}: {
  consultationId: string
  contextEnabled?: boolean
  summary?: string
  summaryVersion?: string | null
}) {
  return (
    <NewConsultationFlow
      existingId={consultationId}
      initialSummary={summary}
      summaryVersion={summaryVersion}
      contextEnabled={contextEnabled}
    />
  )
}
