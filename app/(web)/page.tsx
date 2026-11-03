import { CONTENIDO } from "@/lib/web/contenido"
import { NavWeb } from "@/components/web/nav"
import { ConfianzaWeb, DistintosWeb, HeroWeb, HistoriaWeb, PublicosWeb, VocesWeb } from "@/components/web/secciones"
import { FooterWeb } from "@/components/web/footer"
import { FabWeb } from "@/components/web/fab"
import { ConsultaForm } from "@/components/web/consulta-form"

// Landing pública de labatagris.com (fase B, ADR-036). Estática: con sesión, el proxy redirige al panel antes de llegar.
export default function Landing() {
  const { FORMULARIO } = CONTENIDO
  return (
    <div className="web-root">
      <a href="#contenido" className="web-skip">
        Saltar al contenido
      </a>
      <NavWeb />
      <main id="contenido">
        <HeroWeb />
        <VocesWeb />
        <HistoriaWeb />
        <DistintosWeb />
        <PublicosWeb />
        <ConfianzaWeb />
        <section id="demo" className="web-sec web-form web-oscuro" aria-labelledby="demo-titulo">
          <div className="web-wrap">
            <span className="web-cap">{FORMULARIO.etiqueta}</span>
            <h2 id="demo-titulo">{FORMULARIO.titulo}</h2>
            <div className="web-tarjeta">
              <ConsultaForm />
            </div>
          </div>
        </section>
      </main>
      <FooterWeb />
      <FabWeb />
    </div>
  )
}
