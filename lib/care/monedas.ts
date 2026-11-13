// C4 (minuta UX del 29/10, ADR-040): los gastos se anotan en la moneda de quien los carga, la de su país (o la que
// elija en su perfil), con el formato de ese país. No hay conversión: los totales se suman por moneda. Un gasto
// cargado antes de C4 no tiene moneda y es en pesos argentinos (todos se cargaron con el formato en pesos).
import type { Translator } from "@/lib/i18n/types"

// `nombre` es el nombre en español de referencia (lo usa el alta hasta migrar); en pantalla y en voz alta va el del
// idioma de la persona, con nombreMoneda (careExpenses.currencies). El formato del monto sigue el país de la moneda
// (ADR-040), no el idioma de la interfaz.
type Moneda = { nombre: string; simbolo: string; locale: string }
// El símbolo distingue monedas que en su país se escriben igual («$»): una familia en dos países ve cuál es cuál.
export const MONEDAS: Record<string, Moneda> = {
  ARS: { nombre: "pesos argentinos", simbolo: "$", locale: "es-AR" },
  USD: { nombre: "dólares", simbolo: "US$ ", locale: "es-PA" }, // i18n-ignore: nombre de referencia en español
  UYU: { nombre: "pesos uruguayos", simbolo: "$U ", locale: "es-UY" },
  PEN: { nombre: "soles", simbolo: "S/ ", locale: "es-PE" },
  CRC: { nombre: "colones", simbolo: "₡", locale: "es-CR" },
  GTQ: { nombre: "quetzales", simbolo: "Q ", locale: "es-GT" },
  MXN: { nombre: "pesos mexicanos", simbolo: "MX$ ", locale: "es-MX" },
  CLP: { nombre: "pesos chilenos", simbolo: "CLP$ ", locale: "es-CL" },
  COP: { nombre: "pesos colombianos", simbolo: "COL$ ", locale: "es-CO" },
  BOB: { nombre: "bolivianos", simbolo: "Bs ", locale: "es-BO" },
  BRL: { nombre: "reales", simbolo: "R$ ", locale: "pt-BR" },
  CUP: { nombre: "pesos cubanos", simbolo: "CUP ", locale: "es-CU" },
  DOP: { nombre: "pesos dominicanos", simbolo: "RD$ ", locale: "es-DO" },
  HNL: { nombre: "lempiras", simbolo: "L ", locale: "es-HN" },
  NIO: { nombre: "córdobas", simbolo: "C$ ", locale: "es-NI" }, // i18n-ignore: nombre de referencia en español
  PYG: { nombre: "guaraníes", simbolo: "₲ ", locale: "es-PY" }, // i18n-ignore: nombre de referencia en español
  VES: { nombre: "bolívares", simbolo: "Bs.S ", locale: "es-VE" }, // i18n-ignore: nombre de referencia en español
  EUR: { nombre: "euros", simbolo: "€ ", locale: "es-ES" },
}
// Los países del registro (components/care/proto/onboarding.tsx). Panamá: el balboa equivale al dólar y la minuta dice
// «balboas o dólares», así que se anota en dólares.
export const PAIS_MONEDA: Record<string, string> = {
  Argentina: "ARS", Bolivia: "BOB", Brasil: "BRL", Chile: "CLP", Colombia: "COP", "Costa Rica": "CRC", Cuba: "CUP", Ecuador: "USD",
  "El Salvador": "USD", Guatemala: "GTQ", Honduras: "HNL", México: "MXN", Nicaragua: "NIO", Panamá: "USD", Paraguay: "PYG", Perú: "PEN",
  "Puerto Rico": "USD", "República Dominicana": "DOP", Uruguay: "UYU", Venezuela: "VES", España: "EUR", "Estados Unidos": "USD", Otro: "ARS",
}
const valida = (c: unknown): c is string => typeof c === "string" && Object.hasOwn(MONEDAS, c)
// Los códigos con nombre traducido en careExpenses.currencies (los de MONEDAS).
const CODIGOS = ["ARS", "USD", "UYU", "PEN", "CRC", "GTQ", "MXN", "CLP", "COP", "BOB", "BRL", "CUP", "DOP", "HNL", "NIO", "PYG", "VES", "EUR"] as const
type CodigoMoneda = (typeof CODIGOS)[number]
const conNombre = (c: string): c is CodigoMoneda => (CODIGOS as readonly string[]).includes(c)
/** Nombre de la moneda en el idioma de la persona («pesos argentinos», «Argentine pesos»); un código desconocido, tal cual. */
export const nombreMoneda = (t: Translator<"careExpenses">, codigo: string) => (conNombre(codigo) ? t(`currencies.${codigo}`) : codigo)

/** Moneda de la cuenta: la elegida en el perfil o la de su país; sin país, pesos argentinos. */
export function monedaDe(perfil: { pais?: string | null; moneda?: string | null } | null | undefined): string {
  if (valida(perfil?.moneda)) return perfil.moneda
  const dePais = perfil?.pais ? PAIS_MONEDA[perfil.pais] : undefined
  return dePais ?? "ARS"
}
/** Moneda de un gasto: la que guardó; sin ella (antes de C4), pesos argentinos. */
export const monedaDeGasto = (g: { data: Record<string, unknown> }) => (valida(g.data.moneda) ? g.data.moneda : "ARS")

/** Monto con el formato del país de su moneda: «$25.800», «$U 15.000», «US$ 1,250.5», «₡15 000». */
export function formatoMonto(n: number, codigo: string): string {
  const m = MONEDAS[codigo] ?? { simbolo: `${codigo} `, locale: "es-AR" }
  const numero = new Intl.NumberFormat(m.locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n).replace(/[  ]/g, " ")
  return `${m.simbolo}${numero}`
}

/** Suma por moneda, en el orden en que aparecen. */
export function totalesPorMoneda(items: { data: Record<string, unknown> }[]) {
  const totales = new Map<string, number>()
  for (const g of items) {
    const monto = typeof g.data.monto === "number" ? g.data.monto : Number(g.data.monto) || 0
    const c = monedaDeGasto(g)
    totales.set(c, (totales.get(c) ?? 0) + monto)
  }
  return totales
}
/** «$25.800 + US$ 60.5»; sin gastos, cero en la moneda indicada. */
export function textoTotales(totales: Map<string, number>, porDefecto = "ARS") {
  return totales.size ? [...totales].map(([c, n]) => formatoMonto(n, c)).join(" + ") : formatoMonto(0, porDefecto)
}
/** Las monedas que la voz puede nombrar (C3): las de la lista y el balboa, que se anota en dólares. */
const [primera, ...resto] = [...Object.keys(MONEDAS), "PAB"]
export const CODIGOS_VOZ: [string, ...string[]] = [primera, ...resto]
/** El balboa y el dólar valen lo mismo; el resto es otra moneda. */
export const mismaMoneda = (a: string, b: string) => (a === "PAB" ? "USD" : a) === (b === "PAB" ? "USD" : b)

/** Separador de los centavos en el país de la moneda: «,» en pesos argentinos, «.» en dólares o soles. */
export function separadorDecimal(codigo: string) {
  const locale = MONEDAS[codigo]?.locale ?? "es-AR"
  return new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ","
}
/** El monto escrito, con «,» o «.»: el teclado del teléfono pone el de su región, no el del país de la moneda. El dinero
 *  tiene a lo sumo dos decimales: con dos separadores distintos, el último es el de los centavos; uno repetido separa
 *  miles; uno solo con tres cifras detrás separa miles y con una o dos, centavos. NaN si no es un número. */
export function leerMonto(texto: string) {
  const s = texto.trim().replace(/[\s  ]/g, "")
  if (!/^\d+([.,]\d+)*$/.test(s)) return NaN
  const seps = [...s.matchAll(/[.,]/g)].map((x) => ({ c: x[0], i: x.index ?? 0 }))
  const ultimo = seps[seps.length - 1]
  if (!ultimo) return Number(s)
  const centavos = new Set(seps.map((x) => x.c)).size === 2 || (seps.length === 1 && s.length - ultimo.i - 1 !== 3)
  return Number([...s].map((ch, k) => (ch === "." || ch === "," ? (centavos && k === ultimo.i ? "." : "") : ch)).join(""))
}
