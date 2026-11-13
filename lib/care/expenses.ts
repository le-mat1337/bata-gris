// Gastos (rework mockup 21, CU-10): resumen para compartir y contactos con quienes se comparte.
// Bata Gris no envía nada: arma el texto y abre WhatsApp o el mail del teléfono.
import type { PersonalProfile } from "./quick-items"
import { formatoMonto, monedaDeGasto, textoTotales, totalesPorMoneda } from "./monedas"
import type { AppLocale } from "@/lib/i18n/config"
import { formatDateTime } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"

// ADR-042: el texto sale en el idioma de quien lo arma (pantalla, WhatsApp, mail); los códigos guardados no cambian.
export type GastosI18n = { t: Translator<"careExpenses">; locale: AppLocale }
// Categorías guardadas (códigos); la etiqueta es careExpenses.categories.<código>.
export const CATEGORIAS = ["medicacion", "estudios", "traslados", "cuidado", "consulta", "tramites", "otro"] as const
export type Categoria = (typeof CATEGORIAS)[number]
const esCategoria = (c: string): c is Categoria => (CATEGORIAS as readonly string[]).includes(c)
/** Etiqueta de una categoría guardada; una desconocida, tal cual. */
export const categoriaTexto = (t: Translator<"careExpenses">, codigo: string) => (esCategoria(codigo) ? t(`categories.${codigo}`) : codigo)

export type Periodo = "mes" | "tres" | "todo"
type Gasto = { data: Record<string, unknown> }
const str = (v: unknown) => (typeof v === "string" ? v : "")
const num = (v: unknown) => (typeof v === "number" ? v : 0)
const dayName = (locale: AppLocale, d: string) => formatDateTime(locale, d + "T12:00:00Z", { day: "numeric", month: "long", timeZone: "UTC" })

/** Primer día incluido en el período, contado sobre fechas de calendario (sin horas). */
export function periodoDesde(periodo: Periodo, hoy: string) {
  if (periodo === "mes") return hoy.slice(0, 8) + "01"
  if (periodo === "tres") return new Date(Date.parse(hoy + "T12:00:00Z") - 92 * 86400000).toISOString().slice(0, 10)
  return ""
}
export function enPeriodo<T extends Gasto>(items: T[], periodo: Periodo, hoy: string) {
  const desde = periodoDesde(periodo, hoy)
  return items.filter((i) => !desde || str(i.data.fecha) >= desde)
}
const PERIODO_CLAVE = { mes: "month", tres: "three", todo: "all" } as const
/** «Este mes (desde el 1 de octubre)»; `enLinea` es la forma para el medio de una oración («este mes (…)»). */
export function periodoTexto({ t, locale }: GastosI18n, periodo: Periodo, hoy: string, enLinea = false) {
  const date = dayName(locale, periodoDesde(periodo, hoy))
  const clave = PERIODO_CLAVE[periodo]
  return enLinea ? t(`periodInline.${clave}`, { date }) : t(`period.${clave}`, { date })
}
/** Texto del resumen: solo los gastos del período elegido, con su total. */
export function resumenGastos(i18n: GastosI18n, items: Gasto[], { quien, periodo, hoy }: { quien: string; periodo: Periodo; hoy: string }) {
  const { t, locale } = i18n
  const shown = [...enPeriodo(items, periodo, hoy)].sort((a, b) => str(a.data.fecha).localeCompare(str(b.data.fecha)))
  // C4: cada gasto en su moneda y el total por moneda (sin conversión). Los asteriscos son negrita de WhatsApp.
  return [
    `*${t("summary.title", { who: quien })}*`,
    periodoTexto(i18n, periodo, hoy),
    "",
    ...shown.map((i) => {
      const c = str(i.data.categoria)
      const categoria = (esCategoria(c) ? t(`categories.${c}`) : t("categories.otro")).toLocaleLowerCase(locale)
      return `• ${str(i.data.descripcion) || t("expense")} — ${categoria} — ${formatoMonto(num(i.data.monto), monedaDeGasto(i))}${i.data.nota ? ` (${str(i.data.nota)})` : ""}`
    }),
    "",
    `*${t("summary.total", { total: textoTotales(totalesPorMoneda(shown)) })}*`,
    t("summary.footer"),
  ].join("\n")
}
export type ContactoGastos = NonNullable<PersonalProfile["compartirGastosCon"]>[number]
/** Contactos para compartir gastos. El contacto único anterior a CU-10 se lee como lista de uno; sin nombre, `sinNombre`. */
export function contactosGastos(p: Pick<PersonalProfile, "compartirGastos" | "compartirGastosCon">, sinNombre: string): ContactoGastos[] {
  if (p.compartirGastosCon) return p.compartirGastosCon
  const c = p.compartirGastos
  return c ? [{ id: "00000000-0000-4000-8000-000000000000", nombre: c.nombre || sinNombre, telefono: c.telefono, frecuencia: c.frecuencia }] : []
}
export function whatsappGastos(telefono: string, texto: string) {
  return `https://wa.me/${telefono.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`
}
