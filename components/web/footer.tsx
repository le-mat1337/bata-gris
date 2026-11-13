import Link from "next/link"
import type { Contenido } from "@/lib/web/contenido"
import { LogoGrande } from "./imagenes"
import { MailProtegido } from "./mail-protegido"
import { LanguageSwitcher } from "@/components/i18n/language-switcher"

export function FooterWeb({ c }: { c: Contenido }) {
  const { PIE, MARCA } = c
  return (
    <footer className="web-pie">
      <div className="web-wrap">
        <LogoGrande className="web-pie-logo" alt={MARCA} />
        <p className="web-lema">{PIE.lema}</p>
        <p>
          {PIE.contacto} <MailProtegido />
        </p>
        {/* Las redes van como texto hasta que lleguen sus direcciones. */}
        <p>{PIE.redes.join(" · ")}</p>
        <p className="web-pronto">{PIE.pronto}</p>
        <p>
          <Link href="/privacidad">{PIE.privacidad}</Link>
        </p>
        <LanguageSwitcher signedIn={false} tone="web" />
      </div>
    </footer>
  )
}
