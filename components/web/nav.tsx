import { getTranslations } from "next-intl/server"
import type { Contenido } from "@/lib/web/contenido"
import { Figura } from "./imagenes"
import { LanguageSwitcher } from "@/components/i18n/language-switcher"

export async function NavWeb({ c }: { c: Contenido }) {
  const { NAV, MARCA } = c
  const t = await getTranslations("web.nav")
  return (
    <header className="web-nav">
      <div className="web-wrap">
        <a href="#inicio" className="web-brand" aria-label={t("home", { brand: MARCA })}>
          <Figura size={40} />
          <span aria-hidden="true">{MARCA}</span>
        </a>
        <nav aria-label={t("main")} className="web-links">
          {NAV.enlaces.map((e) => (
            <a key={e.href} href={e.href} className="web-seccion">
              {e.texto}
            </a>
          ))}
          <LanguageSwitcher signedIn={false} tone="web" compact className="web-idioma" />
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
