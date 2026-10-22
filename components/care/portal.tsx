"use client"
import { InicioCirculo, InicioYo } from "./proto/inicio"
import { Diario } from "./proto/diario"
import { Gastos } from "./proto/gastos"
import { useCareView } from "./frame/access"
export type CareScreen = "inicio" | "diario" | "gastos"
// El marco comprueba el acceso (CU-02) y oculta el contenido mientras no puede hacerlo; acá solo se
// elige la pantalla cuando la vista comprobada coincide con la persona pedida.
export function CarePortal({ circleId, noticeId, screen = "inicio", startNew = false }: { circleId?: string; noticeId?: string; screen?: CareScreen; startNew?: boolean }) {
  const { view, verified, people, denied } = useCareView(circleId ?? null, noticeId ?? null)
  if (!view) return null
  const common = { people, profileName: view.session.profile?.name ?? null, enabled: verified }
  const own = !circleId ? people.yo : null
  const patient = view.circle ?? own
  const person = patient ? [people.yo, ...people.familiares].find((p) => p?.circleId === patient.circleId) : null
  if (screen === "diario") return <Diario patient={patient ?? null} enabled={verified} onDenied={denied} profileName={common.profileName} startNew={startNew} />
  if (screen === "gastos") return <Gastos patient={patient ?? null} />
  if (patient && person) return <InicioCirculo key={`${view.account}:${patient.circleId}`} {...common} patient={patient} person={person} noticeId={noticeId} onDenied={denied} />
  return <InicioYo {...common} />
}
