"use client"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { LifeBuoy, Phone } from "lucide-react"
import { recursosApoyo } from "@/lib/care/content/localized"
import { Card, CardTitle, btnSm } from "./ui"

// CU-10: recursos de apoyo según el país del perfil (lib/care/content/recursos_apoyo.json). Solo se
// muestran líneas verificadas; Bata Gris no atiende ni deriva: son teléfonos para llamar.
const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`
export function RecursosApoyo({ pais, id = "recursos" }: { pais: string | null | undefined; id?: string }) {
  const t = useTranslations("careWellbeing"), locale = useLocale()
  // El país decide los teléfonos; el idioma, solo los textos (CU-00).
  const r = recursosApoyo(pais, locale)
  return (
    <Card label={id} className="space-y-3">
      <CardTitle id={id} icon={LifeBuoy}>
        {r.paisNombre ? t("resources.titleIn", { country: r.paisNombre }) : t("resources.title")}
      </CardTitle>
      {r.emergencia ? (
        <>
          <p className="text-[0.9375rem]">{t("resources.danger", { service: r.emergencia.nombre.toLocaleLowerCase(locale) })}</p>
          <a href={tel(r.emergencia.numero)} className={`cuidado-btn ${btnSm} w-full sm:w-auto`}>
            <Phone className="h-5 w-5" aria-hidden="true" />
            {t("resources.call", { number: r.emergencia.numero })}
          </a>
          {r.lineas.length > 0 && (
            <ul className="divide-y divide-care-line" aria-label={t("resources.linesIn", { country: r.paisNombre ?? "" })}>
              {r.lineas.map((l) => (
                <li key={l.numero} className="space-y-1 py-3">
                  <p className="font-medium">{l.nombre}</p>
                  <p className="text-[0.9375rem] text-care-muted">{l.detalle}</p>
                  <a href={tel(l.numero)} className={`cuidado-btn-outline ${btnSm}`}>
                    <Phone className="h-5 w-5" aria-hidden="true" />
                    {l.numero}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="text-[0.9375rem]">
          {pais ? t("resources.dangerLocal") : t("resources.dangerLocalArgentina")} {pais ? t("resources.noLines") : t("resources.addCountryHint")}
        </p>
      )}
      <Link href="/cuidado/perfil" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
        {pais ? t("resources.changeCountry") : t("resources.addCountry")}
      </Link>
    </Card>
  )
}
