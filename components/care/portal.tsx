"use client"
import { useTranslations } from "next-intl"
import { DiarioScreen } from "./sections/diario"
import { ResumenScreen } from "./sections/resumen"
import { GastosScreen } from "./sections/gastos"
import { CareReminders } from "./reminders-panel"
import { ReminderOpening } from "./reminder-opening"
import { CareAssistanceProvider, CareAssistanceSettings } from "./assistance-provider"
import { firstName } from "./proto/people"
import { useCareView } from "./frame/access"
import { CircleHub, circleBase } from "./sections/hub"
import { InicioCuidadora } from "./hoy/inicio"
import { InstructionsScreen } from "./sections/instructions"
import { OwnTurnosScreen, TramitesScreen, TurnosScreen } from "./sections/turnos"
import { HabitsScreen } from "./sections/habits"
import { MembersScreen } from "./sections/members"
import { PageHead, ScreenBody } from "./sections/ui"
import { HoyScreen } from "./hoy/pantalla"
export type CareScreen = "inicio" | "hoy" | "diario" | "resumen" | "gastos" | "medicacion" | "indicaciones" | "turnos" | "tramites" | "habitos" | "avisos" | "integrantes"
// El marco comprueba el acceso (CU-02) y oculta el contenido mientras no puede hacerlo; acá solo se
// elige la pantalla cuando la vista comprobada coincide con la persona pedida.
export function CarePortal({ circleId, noticeId, screen = "inicio", startNew = false }: { circleId?: string; noticeId?: string; screen?: CareScreen; startNew?: boolean }) {
  const t = useTranslations("careShell")
  const { view, verified, people, denied } = useCareView(circleId ?? null, noticeId ?? null)
  if (!view) return null
  const profileName = view.session.profile?.name ?? null
  const own = !circleId ? people.yo : null
  const patient = view.circle ?? own
  const common = { enabled: verified, onDenied: denied }
  if (screen === "diario") return <DiarioScreen key={`${view.account}:${patient?.circleId ?? "yo"}`} patient={patient ?? null} enabled={verified} onDenied={denied} profileName={profileName} startNew={startNew} />
  // C3 (ADR-039): «Cargar por voz» usa la asistencia del círculo; los gastos propios (sin círculo) no la tienen.
  if (screen === "gastos")
    return patient ? (
      <CareAssistanceProvider key={`${view.account}:${patient.circleId}`} circle={patient.circleId} enabled={verified} onDenied={denied} settings={false}>
        <GastosScreen patient={patient} />
      </CareAssistanceProvider>
    ) : (
      <GastosScreen key={`${view.account}:yo`} patient={null} />
    )
  if (screen === "turnos" && !patient) return <OwnTurnosScreen enabled={verified} />
  if (screen === "hoy") return <HoyScreen key={view.account} people={people} enabled={verified} onDenied={denied} />
  if (!patient) return <InicioCuidadora key={view.account} people={people} profileName={profileName} enabled={verified} onDenied={denied} />
  const key = `${view.account}:${patient.circleId}`
  if (noticeId)
    return (
      <ScreenBody key={key}>
        <ReminderOpening id={noticeId} patient={patient} {...common} />
      </ScreenBody>
    )
  if (screen === "resumen") return <ResumenScreen key={key} patient={patient} {...common} />
  if (screen === "medicacion") return <InstructionsScreen key={key} kind="medication" patient={patient} {...common} />
  if (screen === "indicaciones") return <InstructionsScreen key={key} kind="general" patient={patient} {...common} />
  if (screen === "turnos")
    return (
      <CareAssistanceProvider key={key} circle={patient.circleId} enabled={verified} onDenied={denied} settings={false}>
        <TurnosScreen patient={patient} enabled={verified} onDenied={denied} />
      </CareAssistanceProvider>
    )
  if (screen === "tramites") return <TramitesScreen key={key} patient={patient} enabled={verified} />
  if (screen === "habitos") return <HabitsScreen key={key} patient={patient} {...common} />
  if (screen === "integrantes") return <MembersScreen key={key} patient={patient} {...common} startInvite={startNew} />
  if (screen === "avisos")
    return (
      <CareAssistanceProvider key={key} circle={patient.circleId} enabled={verified} onDenied={denied} settings={false}>
        <ScreenBody>
          <PageHead title={t("portal.remindersTitle", { name: firstName(patient.name) })} sub={t("portal.remindersSub")} back={{ href: `${circleBase(patient)}/habitos`, label: t("sections.habitos.label") }} />
          <CareReminders patient={patient} {...common} />
          <CareAssistanceSettings />
        </ScreenBody>
      </CareAssistanceProvider>
    )
  return <CircleHub key={key} patient={patient} people={people} profileName={profileName} {...common} />
}
