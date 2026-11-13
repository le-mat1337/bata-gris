import type { ReactNode } from "react"
import { NextIntlClientProvider } from "next-intl"
import { getLocale } from "next-intl/server"
import { MESSAGES } from "@/messages"
import { AREA_NAMESPACES, type Area } from "@/lib/i18n/areas"

// Proveedor de mensajes por área: el navegador recibe solo los textos de su parte de la plataforma.
export async function AreaIntl({ area, children }: { area: Area; children: ReactNode }) {
  const locale = await getLocale()
  const all = MESSAGES[locale]
  const messages = Object.fromEntries(AREA_NAMESPACES[area].map((ns) => [ns, all[ns]]))
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  )
}
