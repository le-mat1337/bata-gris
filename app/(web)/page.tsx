import { getLocale, getTranslations } from "next-intl/server"
import { contenidoDe } from "@/lib/web/contenido"
import { NavWeb } from "@/components/web/nav"
import { ConfianzaWeb, DistintosWeb, HeroWeb, HistoriaWeb, PublicosWeb, VocesWeb } from "@/components/web/secciones"
import { FooterWeb } from "@/components/web/footer"
import { FabWeb } from "@/components/web/fab"
import { ConsultaForm } from "@/components/web/consulta-form"

// Landing pública de labatagris.com (fase B, ADR-036). Con sesión, el proxy redirige al panel antes de llegar.
// El contenido sale del idioma del pedido (ADR-042) y llega a los componentes por props.
export default async function Landing() {
  const c = contenidoDe(await getLocale())
  const t = await getTranslations("web")
  const { FORMULARIO } = c
  return (
    <div className="web-root">
      <a href="#contenido" className="web-skip">
        {t("skipToContent")}
      </a>
      <NavWeb c={c} />
      <main id="contenido">
        <HeroWeb c={c} />
        <VocesWeb c={c} />
        <HistoriaWeb c={c} />
        <DistintosWeb c={c} />
        <PublicosWeb c={c} />
        <ConfianzaWeb c={c} />
        <section id="demo" className="web-sec web-form web-oscuro" aria-labelledby="demo-titulo">
          <div className="web-wrap">
            <span className="web-cap">{FORMULARIO.etiqueta}</span>
            <h2 id="demo-titulo">{FORMULARIO.titulo}</h2>
            <div className="web-tarjeta">
              <ConsultaForm textos={FORMULARIO} />
            </div>
          </div>
        </section>
      </main>
      <FooterWeb c={c} />
      <FabWeb texto={c.NAV.demo} />
    </div>
  )
}
