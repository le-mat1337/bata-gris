import type { ReactNode } from "react"
import { AreaIntl } from "@/components/i18n/area-intl"

// Mensajes de administración para sus componentes cliente (ADR-042). Sin metadata propia: cada página fija la suya.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AreaIntl area="admin">{children}</AreaIntl>
}
