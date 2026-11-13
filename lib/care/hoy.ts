// C1 (minuta UX del 29/10, ADR-037): reglas del día del cuidado, sin React. Lo usan el inicio de la cuidadora y
// «Tu día de hoy». Los días son AAAA-MM-DD del dispositivo, como el resto de los ítems simples (turnos y trámites);
// las cuentas se hacen en UTC para no depender de la zona ni del cambio de horario.
// La medicación no está acá: sus ocasiones vienen del seguimiento CU-03 y no pasan al día siguiente.
// ADR-042: los textos (fecha larga, plazos, cuándo es un turno) reciben el traductor de «careToday» y el idioma; el
// worker de avisos usa solo las cuentas (pendientesDelDia), sin texto.
import { createTranslator } from "use-intl/core"
import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"
import { capitalize, formatDateTime, monthNames, weekdayNames } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"
import careTodayEs from "@/messages/es-AR/careToday.json"

export type Dia = string
type T = Translator<"careToday">
// Compatibilidad temporal (ADR-042): lib/care/voz.ts (tramo care-network) todavía llama a cuandoTurno sin traductor y
// compara su texto en español. Sin `t`, se usa el español de messages/es-AR (solo este espacio, no todo el catálogo).
// Al integrar los tramos, `t` y `locale` pasan a ser obligatorios y esto se quita.
let esFijo: T | null = null
const traductorEs = () => (esFijo ??= createTranslator({ locale: DEFAULT_LOCALE, messages: { careToday: careTodayEs }, namespace: "careToday" }) as unknown as T)
type Datos = Record<string, unknown>
type ConDatos = { data: Datos }

const str = (v: unknown) => (typeof v === "string" ? v : "")
const marcasDe = (d: Datos) => (Array.isArray(d.marcas) ? d.marcas.filter((m): m is string => typeof m === "string") : [])
const utc = (d: Dia) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))

export function sumarDias(d: Dia, n: number): Dia {
  return new Date(utc(d) + n * 86400000).toISOString().slice(0, 10)
}
export function diasEntre(desde: Dia, hasta: Dia): number {
  return Math.round((utc(hasta) - utc(desde)) / 86400000)
}
/** «Martes 3 de noviembre» · «Tuesday, November 3». */
export function fechaLarga(d: Dia, t: T, locale: AppLocale): string {
  const x = new Date(utc(d))
  return t("dates.long", { weekday: capitalize(locale, weekdayNames(locale)[x.getUTCDay()]), day: x.getUTCDate(), month: monthNames(locale)[x.getUTCMonth()] })
}
/** Hora guardada «HH:MM» para leer: en español, de 24 h y sin el cero inicial si `sinCero` («9:30», como siempre); en
 *  inglés, de 12 h («9:30 AM»). Intl no sirve para el español: según la versión de ICU, es-AR sale con «a. m.». */
export function horaTexto(locale: AppLocale, hora: string, sinCero = true): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hora)
  if (!m) return hora
  if (locale === "es-AR") return sinCero ? hora.replace(/^0(\d)/, "$1") : hora
  return formatDateTime(locale, Date.UTC(2000, 0, 1, Number(m[1]), Number(m[2])), { hour: "numeric", minute: "2-digit", hourCycle: "h12", timeZone: "UTC" })
}

// Trámites, estudios y controles (CU-11): una marca por día hecho; los que se repiten vuelven a vencer según su
// frecuencia. Movido desde components/care/proto/items.tsx sin cambios de criterio.
const FREC_DIAS: Record<string, number | null> = { unico: null, semanal: 7, mensual: 30, "2meses": 60, "6meses": 180, anual: 365 }
/** Próxima fecha de un trámite: la cargada o, si se repite, la última marca más su frecuencia. */
export function proxFecha(d: Datos): Dia | null {
  const dias = FREC_DIAS[str(d.frecuencia)]
  const last = [...marcasDe(d)].sort().at(-1)
  if (!dias || !last) return str(d.fecha) || null
  return sumarDias(last, dias)
}

/** Un trámite único marcado antes de hoy está terminado; marcado hoy, se muestra tildado hasta mañana. `plazo` es la
 *  fecha que tenía antes de la marca de hoy: así uno que se repite y se marca hoy no salta un mes y desaparece. */
export function estadoTramite(d: Datos, hoy: Dia) {
  const marcas = marcasDe(d)
  const hechoHoy = marcas.includes(hoy)
  const prox = proxFecha(d)
  return { prox, terminado: str(d.frecuencia) === "unico" && marcas.length > 0 && !hechoHoy, hechoHoy, plazo: hechoHoy ? proxFecha({ ...d, marcas: marcas.filter((m) => m !== hoy) }) : prox }
}

/** Lo que vence: trámites sin terminar con fecha hasta dentro de `dias`, o ya pasada. Por fecha. */
export function porVencer<T extends ConDatos>(xs: T[], hoy: Dia, dias = 7) {
  return xs
    .map((x) => {
      const e = estadoTramite(x.data, hoy)
      return { x, e, faltan: e.plazo ? diasEntre(hoy, e.plazo) : null }
    })
    .filter(({ e, faltan }) => !e.terminado && faltan !== null && (faltan <= dias || e.hechoHoy))
    .sort((a, b) => (a.faltan as number) - (b.faltan as number))
    .map(({ x, e, faltan }) => ({ ...x, faltan: faltan as number, hechoHoy: e.hechoHoy }))
}

/** Trámites sin fecha y sin terminar («Autorización de la obra social»). */
export function tramitesSinFecha<T extends ConDatos>(xs: T[], hoy: Dia) {
  return xs
    .map((x) => ({ x, e: estadoTramite(x.data, hoy) }))
    .filter(({ e }) => !e.plazo && !e.terminado)
    .map(({ x, e }) => ({ ...x, hechoHoy: e.hechoHoy }))
}

export function etiquetaVence(faltan: number, t: T): string {
  if (faltan === 0) return t("due.today")
  if (faltan === 1) return t("due.tomorrow")
  if (faltan > 1) return t("due.inDays", { count: faltan })
  return faltan === -1 ? t("due.yesterday") : t("due.daysAgo", { count: -faltan })
}

const clave = (x: ConDatos) => `${str(x.data.fecha)}${str(x.data.hora) || "99:99"}`
const entre = <T extends ConDatos>(xs: T[], desde: Dia, hasta: Dia) =>
  xs.filter((x) => str(x.data.fecha) && str(x.data.fecha) >= desde && str(x.data.fecha) <= hasta).sort((a, b) => clave(a).localeCompare(clave(b)))

export const turnosProximos = <T extends ConDatos>(xs: T[], hoy: Dia, dias = 7) => entre(xs, hoy, sumarDias(hoy, dias))
export const turnosDeHoy = <T extends ConDatos>(xs: T[], hoy: Dia) => entre(xs, hoy, hoy)
/** Turnos de los días anteriores sin confirmar si se realizaron: lo que «pasa al día siguiente con aviso». */
export const turnosSinConfirmar = <T extends ConDatos>(xs: T[], hoy: Dia, dias = 7) =>
  entre(xs, sumarDias(hoy, -dias), sumarDias(hoy, -1)).filter((x) => x.data.realizado !== true && x.data.realizado !== false)

/** «Hoy 10:00», «Mañana 9:30», «Lun 15:30»; desde una semana, con la fecha: «Mar 10/11 15:30» (en inglés, «Tue 11/10 3:30 PM»). */
export function cuandoTurno(fecha: Dia, hora: string | null, hoy: Dia, tr?: T, locale: AppLocale = DEFAULT_LOCALE): string {
  const t = tr ?? traductorEs()
  const faltan = diasEntre(hoy, fecha)
  const x = new Date(utc(fecha))
  const corto = capitalize(locale, weekdayNames(locale, "short")[x.getUTCDay()])
  const dia =
    faltan === 0 ? t("dates.today") : faltan === 1 ? t("dates.tomorrow") : faltan === -1 ? t("dates.yesterday") : faltan > 1 && faltan < 7 ? corto : t("dates.shortWithDate", { weekday: corto, day: x.getUTCDate(), month: x.getUTCMonth() + 1 })
  return hora ? `${dia} ${horaTexto(locale, hora)}` : dia
}

/** Marca o desmarca hoy, sin tocar las otras marcas. */
export function alternarMarca(d: Datos, hoy: Dia): string[] {
  const marcas = marcasDe(d)
  return marcas.includes(hoy) ? marcas.filter((m) => m !== hoy) : [...marcas, hoy]
}

/** «N cosas para hoy · M hechas»: cuenta lo que «Tu día de hoy» deja tildar. Un turno propio del perfil (`item: null`)
 *  se muestra pero no se tilda, así que no cuenta. */
export function conteoDia(p: { ocasiones: { total: number; hechas: number }; turnosHoy: (ConDatos & { item?: unknown })[]; sinConfirmar: ConDatos[]; vence: { hechoHoy: boolean }[]; pendientes: { hechoHoy: boolean }[] }) {
  const turnos = p.turnosHoy.filter((t) => t.item !== null)
  const tildes = [...p.vence, ...p.pendientes]
  return {
    total: p.ocasiones.total + turnos.length + p.sinConfirmar.length + tildes.length,
    hechas: p.ocasiones.hechas + turnos.filter((t) => t.data.realizado === true).length + tildes.filter((t) => t.hechoHoy).length,
  }
}

/** C2b (ADR-041): lo que queda sin tildar en «Tu día de hoy», para el aviso de la mañana «Tenés N cosas para hoy». El
 *  worker lo calcula al enviar con los turnos y trámites de los círculos y las ocasiones de hoy que da la base: las
 *  mismas reglas que la pantalla, sin los turnos propios del perfil (que tampoco cuentan ahí). */
export function pendientesDelDia(p: { hoy: Dia; items: { kind: "turno" | "tramite"; data: Datos }[]; ocasiones: { total: number; hechas: number } }): number {
  const de = (kind: "turno" | "tramite") => p.items.filter((x) => x.kind === kind).map((x) => ({ item: {}, data: x.data }))
  const turnos = de("turno"), tramites = de("tramite")
  const c = conteoDia({ ocasiones: p.ocasiones, turnosHoy: turnosDeHoy(turnos, p.hoy), sinConfirmar: turnosSinConfirmar(turnos, p.hoy), vence: porVencer(tramites, p.hoy), pendientes: tramitesSinFecha(tramites, p.hoy) })
  return c.total - c.hechas
}
