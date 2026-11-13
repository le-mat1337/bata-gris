import type { Metadata } from "next"
import Link from "next/link"
import { getLocale } from "next-intl/server"
import { BrandMark } from "@/components/layout/brand-mark"
import { PoliticaEs, TITULO_ES } from "./politica.es"
import { PoliticaEn, TITULO_EN } from "./politica.en"

/**
 * Política de privacidad pública (ADR-034). Describe solo lo que la plataforma hace hoy; si cambia el tratamiento de
 * datos (proveedores, retención, IA), hay que actualizar el texto y la fecha en los dos idiomas. Idiomas (ADR-042): el
 * español prevalece; el inglés es una traducción de cortesía y lo dice al comienzo.
 */
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getLocale()) === "en-US" ? TITULO_EN : TITULO_ES }
}

export default async function PrivacyPage() {
  const english = (await getLocale()) === "en-US"
  return (
    <main id="contenido" className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
      <Link href="/" className="inline-block">
        <BrandMark className="mb-8" />
      </Link>
      {english ? <PoliticaEn /> : <PoliticaEs />}
    </main>
  )
}
