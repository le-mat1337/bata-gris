// C3 (minuta UX del 29/10, ADR-039): «Cargar por voz». El proveedor propone los campos de un gasto o un turno sin
// convertir fechas relativas (regla de CU-05); acá se resuelven con la fecha del dispositivo y se arma lo que se
// muestra y se lee antes de guardar. Nada se guarda sin «Sí, guardar».
// ADR-042: los textos salen en el idioma de la persona (careExpenses.voice). Los días relativos y de la semana que
// devuelve el proveedor («hoy», «pasado mañana», «miércoles») son códigos internos en español: se interpretan igual
// en cualquier idioma y solo se traduce lo que se muestra o se lee.
import type { Quick } from "./assistance"
import { categoriaTexto } from "./expenses"
import { diasEntre, sumarDias, type Dia } from "./hoy"
import { nombreMoneda, mismaMoneda } from "./monedas"
import type { AppLocale } from "@/lib/i18n/config"
import { capitalize, formatDateTime, formatDay, formatNumber, monthNames, weekdayNames } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"

export type VozI18n = { t: Translator<"careExpenses">; locale: AppLocale }
type GastoQuick = Extract<Quick, { kind: "gasto" }>
type TurnoQuick = Extract<Quick, { kind: "turno" }>
type DiaSemana = NonNullable<TurnoQuick["diaSemana"]>
// C4: `moneda` es null mientras la familia no eligió entre la que nombró y la de su cuenta.
export type GastoData = { categoria: string; monto: number; moneda: string | null; frecuencia: string; descripcion: string; telefono: string; nota: string; fecha: Dia }
export type TurnoData = { medico: string | null; especialidad: string; fecha: Dia | null; hora: string | null }

// Códigos del proveedor, en el orden de Date.getUTCDay (0 = domingo).
// i18n-ignore: tokens internos del proveedor, no texto visible
const ORDEN: DiaSemana[] = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
const utc = (d: Dia) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)), 12)
const diaDeSemana = (d: Dia) => new Date(utc(d)).getUTCDay()

const valida = (d: Dia) => { const x = new Date(`${d}T12:00:00Z`); return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d }
/** Día y mes sin año: un turno va a la próxima vez que cae (hoy incluido); un gasto, a la última que ya pasó. */
export function conAnio(hoy: Dia, diaMes: string, sentido: "proximo" | "pasado") {
  const anio = Number(hoy.slice(0, 4))
  const candidatos = [anio - 1, anio, anio + 1].map((y) => `${y}-${diaMes}`).filter(valida)
  return (sentido === "proximo" ? candidatos.find((d) => d >= hoy) : [...candidatos].reverse().find((d) => d <= hoy)) ?? null
}
// La fecha completa del aviso: en español «12/11/2026» (sin ceros, como siempre); en inglés, el estilo medio de
// formatDay («Nov 12, 2026») para no confundir mes y día.
const fechaCompleta = (locale: AppLocale, d: Dia) =>
  locale === "es-AR" ? formatDateTime(locale, utc(d), { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" }) : formatDay(locale, d)
const avisoAnio = ({ t, locale }: VozI18n, diaMes: string, fecha: Dia) =>
  t("voice.yearNotice", { day: String(Number(diaMes.slice(3, 5))), month: monthNames(locale)[Number(diaMes.slice(0, 2)) - 1], date: fechaCompleta(locale, fecha) })

/** El próximo día con ese nombre; si es hoy, el de la semana que viene (y se avisa). */
export function proximoDia(hoy: Dia, dia: DiaSemana) {
  const delta = (ORDEN.indexOf(dia) - diaDeSemana(hoy) + 7) % 7
  return { fecha: sumarDias(hoy, delta || 7), esHoy: delta === 0 }
}

/** C4 (ADR-040): sin moneda dicha, la de la cuenta; si se nombró otra, `monedas` = [dicha, cuenta] y se elige con un
 *  toque. El balboa se anota en dólares. */
export function resolverGasto(i18n: VozI18n, q: GastoQuick, hoy: Dia, monedaCuenta: string) {
  const { t } = i18n
  const faltan: string[] = [], avisos: string[] = []
  const rel = q.diaRelativo ? { hoy: 0, ayer: -1, anteayer: -2 }[q.diaRelativo] : null
  let fecha = q.fecha ?? (rel !== null ? sumarDias(hoy, rel) : null)
  if (!fecha && q.diaMes) {
    fecha = conAnio(hoy, q.diaMes, "pasado")
    if (fecha) avisos.push(avisoAnio(i18n, q.diaMes, fecha))
  }
  if (!fecha) avisos.push(t("voice.expense.noDate"))
  if (!q.categoria) avisos.push(t("voice.expense.noCategory"))
  if (!q.monto) faltan.push(t("voice.expense.missingAmount"))
  const dicha = q.moneda ? (mismaMoneda(q.moneda, "USD") ? "USD" : q.moneda) : null
  const monedas = dicha && !mismaMoneda(dicha, monedaCuenta) ? [dicha, monedaCuenta] : null
  const data: GastoData = { categoria: q.categoria ?? "otro", monto: q.monto ?? 0, moneda: monedas ? null : monedaCuenta, frecuencia: q.frecuencia ?? "unico", descripcion: (q.descripcion ?? "").slice(0, 300), telefono: "", nota: "", fecha: fecha ?? hoy }
  return { data, faltan, avisos, monedas }
}

export function resolverTurno(i18n: VozI18n, q: TurnoQuick, hoy: Dia) {
  const { t, locale } = i18n
  const faltan: string[] = [], avisos: string[] = []
  let fecha: Dia | null = q.fecha
  if (!fecha && q.diaRelativo) fecha = sumarDias(hoy, { hoy: 0, mañana: 1, "pasado mañana": 2 }[q.diaRelativo])
  if (!fecha && q.diaMes) {
    fecha = conAnio(hoy, q.diaMes, "proximo")
    if (fecha) avisos.push(avisoAnio(i18n, q.diaMes, fecha))
  }
  if (!fecha && q.diaSemana) {
    const p = proximoDia(hoy, q.diaSemana)
    fecha = p.fecha
    if (p.esHoy) avisos.push(t("voice.appointment.sameWeekday", { weekday: weekdayNames(locale)[ORDEN.indexOf(q.diaSemana)] }))
  }
  if (!fecha) avisos.push(t("voice.appointment.noDay"))
  const hora = q.hora && /^([01]\d|2[0-3]):[0-5]\d$/.test(q.hora) ? q.hora : null
  if (q.hora && !hora) avisos.push(t("voice.appointment.noTime"))
  // El turno pide quién atiende; si solo se dijo la especialidad, se usa como nombre.
  const medico = q.medico?.trim() || q.especialidad?.trim() || null
  if (!medico) faltan.push(t("voice.appointment.missingDoctor"))
  const data: TurnoData = { medico, especialidad: q.especialidad?.trim() ?? "", fecha, hora }
  return { data, faltan, avisos }
}

// C4: en voz alta, el número como se lee en el idioma de la persona y el nombre de la moneda: un lector puede decir
// «dólares» por «$».
const numeroHablado = (locale: AppLocale, n: number) => formatNumber(locale, n, { maximumFractionDigits: 2 })
export const montoHablado = ({ t, locale }: VozI18n, n: number, codigo: string) => `${numeroHablado(locale, n)} ${nombreMoneda(t, codigo)}`

/** La hora de un turno («HH:MM»): en español, tal cual («15:30»); en inglés, con AM/PM («3:30 PM»). */
export function horaTexto(locale: AppLocale, hora: string) {
  const m = /^(\d{2}):(\d{2})$/.exec(hora)
  if (locale === "es-AR" || !m) return hora
  return formatDateTime(locale, Date.UTC(2000, 0, 1, Number(m[1]), Number(m[2])), { hour: "numeric", minute: "2-digit", timeZone: "UTC" })
}
// Día y mes cortos: «6/11» en español; «Nov 6» en inglés.
const diaMes = (locale: AppLocale, d: Dia) =>
  formatDateTime(locale, utc(d), locale === "es-AR" ? { day: "numeric", month: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" })

/** «Hoy, 2/11», «Mañana, 3/11», «Ayer, 1/11»; si no, «Vie 6/11» (en inglés: «Today, Nov 2», «Fri, Nov 6»). */
export function fechaCorta({ t, locale }: VozI18n, d: Dia, hoy: Dia) {
  const date = diaMes(locale, d)
  const faltan = diasEntre(hoy, d)
  if (faltan === 0) return t("voice.date.today", { date })
  if (faltan === 1) return t("voice.date.tomorrow", { date })
  if (faltan === -1) return t("voice.date.yesterday", { date })
  return t("voice.date.weekday", { weekday: capitalize(locale, weekdayNames(locale, "short")[diaDeSemana(d)]), date })
}

/** Lo que se lee en voz alta antes de guardar: solo lo propuesto, con la pregunta al final. */
export function lecturaGasto(i18n: VozI18n, d: GastoData, persona: string, hoy: Dia, monedas: string[] | null = null) {
  const { t, locale } = i18n
  const monto = !d.monto ? [] : [t("voice.expense.readAmount", { amount: d.moneda ? montoHablado(i18n, d.monto, d.moneda) : numeroHablado(locale, d.monto) })]
  const elegir = !d.moneda && monedas ? [t("voice.expense.readChoose", { said: nombreMoneda(t, monedas[0]), account: nombreMoneda(t, monedas[1]) })] : []
  return [
    t("voice.expense.readTitle", { name: persona }),
    ...monto,
    ...elegir,
    t("voice.expense.readCategory", { category: categoriaTexto(t, d.categoria) }),
    ...(d.descripcion ? [t("voice.expense.readDetail", { detail: d.descripcion })] : []),
    t("voice.expense.readDate", { date: fechaCorta(i18n, d.fecha, hoy) }),
    t("voice.askSave"),
  ]
}
export function lecturaTurno(i18n: VozI18n, d: TurnoData, persona: string, hoy: Dia) {
  const { t, locale } = i18n
  return [
    t("voice.appointment.readTitle", { name: persona }),
    ...(d.medico ? [t("voice.appointment.readWith", { who: d.medico })] : []),
    ...(d.fecha ? [t("voice.appointment.readDay", { date: fechaCorta(i18n, d.fecha, hoy) })] : []),
    ...(d.hora ? [t("voice.appointment.readTime", { time: horaTexto(locale, d.hora) })] : []),
    t("voice.askSave"),
  ]
}
