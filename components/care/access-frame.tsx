import type { ReactNode } from "react"
import "./care.css"
export function CareAccessFrame({
  title,
  description,
  children,
  back = "/login?care=1",
}: {
  title: string
  description?: string
  children: ReactNode
  back?: string
}) {
  return (
    <div className="care-root">
      <div className="care-frame">
        <main className="care-access">
          <a className="care-back" href={back}>
            ← volver
          </a>
          <header className="care-access-header">
            <div className="care-logo">bata gris</div>
            <h1>{title}</h1>
            {description && <p className="care-sub">{description}</p>}
          </header>
          {children}
        </main>
      </div>
    </div>
  )
}
