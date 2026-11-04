import { CONTENIDO } from "@/lib/web/contenido"
import { Figura } from "./imagenes"

const { NAV, MARCA } = CONTENIDO

export function NavWeb() {
  return (
    <header className="web-nav">
      <div className="web-wrap">
        <a href="#inicio" className="web-brand" aria-label={`${MARCA}, inicio de la página`}>
          <Figura size={40} />
          <span aria-hidden="true">{MARCA}</span>
        </a>
        <nav aria-label="Principal" className="web-links">
          {NAV.enlaces.map((e) => (
            <a key={e.href} href={e.href} className="web-seccion">
              {e.texto}
            </a>
          ))}
          <a href="/login" className="web-ingresar">
            {NAV.ingresar}
          </a>
          <a href="#demo" className="web-btn">
            {NAV.demo}
          </a>
        </nav>
      </div>
    </header>
  )
}
