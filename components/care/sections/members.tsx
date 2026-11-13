"use client"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { Bell, ListChecks } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { CareCoordination } from "../coordination-panel"
import { useFollow } from "../proto/use-follow"
import { instructionLabel } from "../instruction-summary"
import { Card, CardTitle, Empty, ErrorBox, Note, PageHead, ScreenBody } from "./ui"
import { circleBase } from "./hub"
import { InviteFamily } from "./invite-family"
import { lugarDe } from "@/lib/care/personal"

// Integrantes (mockup 18): quiénes cuidan, propuestas y «quién se ocupa» de cada organización (CU-08);
// desde CU-10, invitar a otro familiar a compartir el cuidado.
export function MembersScreen({ patient, enabled, onDenied, startInvite = false }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; startInvite?: boolean }) {
  const t = useTranslations("careNetwork")
  const ti = useTranslations("careInstructions")
  const td = useTranslations("careDeliveries")
  const tw = useTranslations("careWellbeing")
  const follow = useFollow(patient, enabled, onDenied)
  const open = follow.schedules.filter((s) => !s.closedAt)
  const base = circleBase(patient)
  return (
    <ScreenBody>
      <PageHead title={t("members.title")} sub={`${patient.name} · ${lugarDe(patient, tw)}`} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          <CareCoordination patient={patient} enabled={enabled} onDenied={onDenied} />
          <InviteFamily patient={patient} enabled={enabled} onDenied={onDenied} startOpen={startInvite} />
        </div>
        <Card label="orgs" /* i18n-ignore: id del título */>
          <CardTitle id="orgs" icon={ListChecks}>
            {t("members.routinesTitle")}
          </CardTitle>
          {follow.error && (
            <div className="mt-3">
              <ErrorBox onRetry={() => void follow.reload()}>{follow.error}</ErrorBox>
            </div>
          )}
          {!follow.habits && !follow.error && <div className="cuidado-skel mt-3 h-16" aria-hidden="true" />}
          {follow.habits && open.length === 0 && (
            <div className="mt-3">
              <Empty>{t("members.noRoutines")}</Empty>
            </div>
          )}
          <div className="mt-1 divide-y divide-care-line">
            {open.map((s) => (
              <CareCoordination key={s.id} patient={patient} enabled={enabled} onDenied={onDenied} schedule={s} title={instructionLabel(s.source.content, s.source.professionalSource, ti, td)} />
            ))}
          </div>
        </Card>
      </div>
      <Note>{t("members.note")}</Note>
      <Link href={`${base}/avisos`} className="cuidado-btn-outline w-full sm:w-auto">
        <Bell className="h-5 w-5" aria-hidden="true" />
        {t("members.reviewNotifications")}
      </Link>
    </ScreenBody>
  )
}
