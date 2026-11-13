import type { ReactNode } from "react"
import { AreaIntl } from "@/components/i18n/area-intl"

// El perfil vive fuera de (protected) pero monta el AppShell: recibe los mensajes del lado médico (ADR-042).
export default function ProfileLayout({ children }: { children: ReactNode }) {
  return <AreaIntl area="staff">{children}</AreaIntl>
}
