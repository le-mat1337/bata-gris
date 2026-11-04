// Gastos (rework mockup 21, CU-10): resumen para compartir y contactos con quienes se comparte.
// Bata Gris no envía nada: arma el texto y abre WhatsApp o el mail del teléfono.
import type { PersonalProfile } from "./quick-items"
import { formatoMonto, monedaDeGasto, textoTotales, totalesPorMoneda } from "./monedas"

export const CAT_LABEL: Record<string, string> = {
  medicacion: "Medicación",
  estudios: "Estudios",
  traslados: "Traslados",
  cuidado: "Cuidado",
  consulta: "Consulta",
  tramites: "Trámites",
  otro: "Otro",
}
export type Periodo = "mes" | "tres" | "todo"
type Gasto = { data: Record<string, unknown> }
const str = (v: unknown) => (typeof v === "string" ? v : "")
const num = (v: unknown) => (typeof v === "number" ? v : 0)
export const pesos = (n: number) => "$" + Math.round(n).toLocaleString("es-AR")
const dayName = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "UTC" })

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
export function periodoTexto(periodo: Periodo, hoy: string) {
  const desde = periodoDesde(periodo, hoy)
  return periodo === "mes" ? `Este mes (desde el ${dayName(desde)})` : periodo === "tres" ? `Últimos 3 meses (desde el ${dayName(desde)})` : "Todos los gastos cargados"
}
/** Texto del resumen: solo los gastos del período elegido, con su total. */
export function resumenGastos(items: Gasto[], { quien, periodo, hoy }: { quien: string; periodo: Periodo; hoy: string }) {
  const shown = [...enPeriodo(items, periodo, hoy)].sort((a, b) => str(a.data.fecha).localeCompare(str(b.data.fecha)))
  // C4: cada gasto en su moneda y el total por moneda (sin conversión).
  return [
    `*Resumen de gastos · ${quien}*`,
    periodoTexto(periodo, hoy),
    "",
    ...shown.map((i) => `• ${str(i.data.descripcion) || "Gasto"} — ${(CAT_LABEL[str(i.data.categoria)] ?? "Otro").toLowerCase()} — ${formatoMonto(num(i.data.monto), monedaDeGasto(i))}${i.data.nota ? ` (${str(i.data.nota)})` : ""}`),
    "",
    `*Total: ${textoTotales(totalesPorMoneda(shown))}*`,
    "Preparado con Bata Gris",
  ].join("\n")
}
export type ContactoGastos = NonNullable<PersonalProfile["compartirGastosCon"]>[number]
/** Contactos para compartir gastos. El contacto único anterior a CU-10 se lee como lista de uno. */
export function contactosGastos(p: Pick<PersonalProfile, "compartirGastos" | "compartirGastosCon">): ContactoGastos[] {
  if (p.compartirGastosCon) return p.compartirGastosCon
  const c = p.compartirGastos
  return c ? [{ id: "00000000-0000-4000-8000-000000000000", nombre: c.nombre || "Contacto", telefono: c.telefono, frecuencia: c.frecuencia }] : []
}
export function whatsappGastos(telefono: string, texto: string) {
  return `https://wa.me/${telefono.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`
}
