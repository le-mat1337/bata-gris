import type { ReactNode } from "react"
import "./care.css"
import "./proto.css"
import { css } from "./proto/css"

// sc-auth (cuidador.html 582–627): mismo marco, logo, título y subtítulo.
export function CareAccessFrame({
  title,
  description,
  children,
  back = "/login/cuidado",
}: {
  title: string
  description?: string
  children: ReactNode
  back?: string
}) {
  return (
    <div className="care-root">
      <div className="app-frame">
        <div className="app-shell">
          <div className="sc on" id="sc-auth">
            <main className="care-access" style={css("flex:1;overflow-y:auto;padding:30px 20px 48px")}>
              <div style={css("margin-bottom:10px")}>
                <a href={back} style={css("font-size:0.875rem;color:var(--muted);cursor:pointer;text-decoration:underline")}>
                  ← volver
                </a>
              </div>
              <header style={css("text-align:center;margin-bottom:24px")}>
                <div className="t-logo" style={css("margin-bottom:8px")}>
                  bata gris
                </div>
                <h1 id="auth-titulo" style={css("font-size:1.75rem;font-weight:500;margin-bottom:8px")}>
                  {title}
                </h1>
                {description && <p style={css("font-size:1rem;color:var(--muted)")}>{description}</p>}
              </header>
              {children}
            </main>
          </div>
        </div>
      </div>
    </div>
  )
}
