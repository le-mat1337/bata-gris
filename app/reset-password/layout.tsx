import type { ReactNode } from "react"
import { AreaIntl } from "@/components/i18n/area-intl"

// Mensajes de acceso (ingreso, invitaciones y recuperación) para los componentes cliente de esta área (ADR-042).
export default function AuthAreaLayout({ children }: { children: ReactNode }) {
  return <AreaIntl area="auth">{children}</AreaIntl>
}
