import type { ReactNode } from "react"
import "./care.css"
import "./proto.css"
import { AccessCard, AccessHead } from "./frame/pieces"

// Ingreso, invitación y recuperación del cuidado (mockup 15): la misma tarjeta que el lado médico,
// con la mascota y las fuentes de la marca (L9).
export function CareAccessFrame({ title, description, children, back }: { title: string; description?: string; children: ReactNode; back?: string | null }) {
  return (
    <div className="care-root">
      <main id="care-content">
        <AccessCard back={back ? { href: back } : undefined}>
          <AccessHead title={title} sub={description} titleId="auth-titulo" />
          {children}
        </AccessCard>
      </main>
    </div>
  )
}

/** Marco de acceso sin encabezado propio (enlaces no válidos, prueba vencida). */
export function CareAccessPage({ children, back, wide }: { children: ReactNode; back?: string; wide?: boolean }) {
  return (
    <div className="care-root">
      <main id="care-content">
        <AccessCard back={back ? { href: back } : undefined} wide={wide}>
          {children}
        </AccessCard>
      </main>
    </div>
  )
}
