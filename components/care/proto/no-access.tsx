"use client"
import { useRef, useState } from "react"
import { Briefcase, LogOut } from "lucide-react"
import { LogoutDialog, Mascota } from "../frame/pieces"

// Cuenta sin perfil ni vínculos de cuidado (personal médico o administración): no se muestra un espacio
// cuyas acciones fallarían. Administración habilita los accesos (mockup 14, «Sin accesos»).
export function CareNoAccess({ work }: { work: string | null }) {
  const [logout, setLogout] = useState(false)
  const salir = useRef<HTMLButtonElement>(null)
  return (
    <div className="care-root">
      <form hidden id="care-logout" action="/logout" method="post">
        <input type="hidden" name="care" value="1" />
      </form>
      <main id="care-content" className="mx-auto max-w-[480px] space-y-5 px-4 py-10 text-center">
        <Mascota className="mx-auto h-32 w-auto" />
        <h1 className="cuidado-title text-[1.625rem] leading-tight">No tenés accesos de cuidado habilitados</h1>
        <p className="text-care-muted">Administración habilita a quién podés acompañar. Cuando lo haga, te llega una invitación con un enlace.</p>
        <div className="flex flex-col gap-2">
          {work && (
            <a href={work} className="cuidado-btn w-full">
              <Briefcase className="h-5 w-5" aria-hidden="true" />
              Ir al trabajo
            </a>
          )}
          <button ref={salir} type="button" className="cuidado-btn-outline w-full" onClick={() => setLogout(true)}>
            <LogOut className="h-5 w-5" aria-hidden="true" />
            Salir
          </button>
        </div>
      </main>
      <LogoutDialog open={logout} onOpenChange={setLogout} form="care-logout" returnFocus={() => salir.current} />
    </div>
  )
}
