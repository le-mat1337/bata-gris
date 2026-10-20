"use client"
import { FloatingPills, Screen, Topbar } from "./shell"
import { css } from "./css"

// Cuenta sin perfil ni vínculos de cuidado (personal médico o administración): no se muestra un espacio
// cuyas acciones fallarían. Administración habilita los accesos.
export function CareNoAccess({ work }: { work: string | null }) {
  return (
    <Screen id="inicio">
      <form hidden id="care-logout" action="/logout" method="post">
        <input type="hidden" name="care" value="1" />
      </form>
      <FloatingPills back={false} work={work} logoutForm="care-logout" />
      <Topbar title="Hola" sub="cuidado" titleId="ini-n" subId="ini-s" />
      <main className="scroll" id="care-content">
        <div className="card c-dark" role="status" style={css("margin-top:16px")}>
          <div style={css("font-size:1rem;font-weight:500;margin-bottom:6px")}>No tenés accesos de cuidado habilitados.</div>
          <div style={css("font-size:0.9375rem;color:var(--muted);line-height:1.5")}>
            Administración habilita a quién podés acompañar. Cuando lo haga, te llega una invitación con un enlace.
          </div>
          {work && (
            <a className="btn b-out" href={work} style={css("display:block;text-align:center;text-decoration:none;margin-top:12px")}>
              💼 ir al trabajo
            </a>
          )}
        </div>
      </main>
    </Screen>
  )
}
