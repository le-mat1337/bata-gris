// C3 (minuta UX del 29/10, ADR-039): «Cargar por voz». El proveedor propone los campos de un gasto o un turno sin
// convertir fechas relativas (regla de CU-05); acá se resuelven con la fecha del dispositivo y se arma lo que se
// muestra y se lee antes de guardar. Nada se guarda sin «Sí, guardar».
import type { Quick } from "./assistance"
import { CAT_LABEL } from "./expenses"
import { cuandoTurno, sumarDias, type Dia } from "./hoy"

type GastoQuick = Extract<Quick, { kind: "gasto" }>
type TurnoQuick = Extract<Quick, { kind: "turno" }>
type DiaSemana = NonNullable<TurnoQuick["diaSemana"]>
export type GastoData = { categoria: string; monto: number; frecuencia: string; descripcion: string; telefono: string; nota: string; fecha: Dia }
export type TurnoData = { medico: string | null; especialidad: string; fecha: Dia | null; hora: string | null }

const ORDEN: DiaSemana[] = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
const diaDeSemana = (d: Dia) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))).getUTCDay()

/** El próximo día con ese nombre; si es hoy, el de la semana que viene (y se avisa). */
export function proximoDia(hoy: Dia, dia: DiaSemana) {
  const delta = (ORDEN.indexOf(dia) - diaDeSemana(hoy) + 7) % 7
  return { fecha: sumarDias(hoy, delta || 7), esHoy: delta === 0 }
}

export function resolverGasto(q: GastoQuick, hoy: Dia) {
  const faltan: string[] = [], avisos: string[] = []
  const rel = q.diaRelativo ? { hoy: 0, ayer: -1, anteayer: -2 }[q.diaRelativo] : null
  const fecha = q.fecha ?? (rel !== null ? sumarDias(hoy, rel) : null)
  if (!fecha) avisos.push("No dijiste la fecha: queda la de hoy. Revisala.")
  if (!q.categoria) avisos.push("No quedó clara la categoría: queda «Otro». Revisá la categoría.")
  if (!q.monto) faltan.push("el monto")
  const data: GastoData = { categoria: q.categoria ?? "otro", monto: q.monto ?? 0, frecuencia: q.frecuencia ?? "unico", descripcion: (q.descripcion ?? "").slice(0, 300), telefono: "", nota: "", fecha: fecha ?? hoy }
  return { data, faltan, avisos }
}

export function resolverTurno(q: TurnoQuick, hoy: Dia) {
  const faltan: string[] = [], avisos: string[] = []
  let fecha: Dia | null = q.fecha
  if (!fecha && q.diaRelativo) fecha = sumarDias(hoy, { hoy: 0, mañana: 1, "pasado mañana": 2 }[q.diaRelativo])
  if (!fecha && q.diaSemana) {
    const p = proximoDia(hoy, q.diaSemana)
    fecha = p.fecha
    if (p.esHoy) avisos.push(`Dijiste «el ${q.diaSemana}» y hoy es ${q.diaSemana}: queda el ${q.diaSemana} que viene. Revisá la fecha.`)
  }
  if (!fecha) avisos.push("No dijiste el día: el turno queda sin fecha.")
  const hora = q.hora && /^([01]\d|2[0-3]):[0-5]\d$/.test(q.hora) ? q.hora : null
  if (q.hora && !hora) avisos.push("No quedó clara la hora: revisala.")
  // El turno pide quién atiende; si solo se dijo la especialidad, se usa como nombre.
  const medico = q.medico?.trim() || q.especialidad?.trim() || null
  if (!medico) faltan.push("el médico o la especialidad")
  const data: TurnoData = { medico, especialidad: q.especialidad?.trim() ?? "", fecha, hora }
  return { data, faltan, avisos }
}

export const montoTexto = (n: number) => `$ ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n)}`

/** «Hoy, 2/11», «Mañana, 3/11», «Ayer, 1/11»; si no, «Vie 6/11». */
export function fechaCorta(d: Dia, hoy: Dia) {
  const dm = `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`
  const c = cuandoTurno(d, null, hoy)
  return ["Hoy", "Mañana", "Ayer"].includes(c) ? `${c}, ${dm}` : c.includes("/") ? c : `${c} ${dm}`
}

/** Lo que se lee en voz alta antes de guardar: solo lo propuesto, con la pregunta al final. */
export function lecturaGasto(d: GastoData, persona: string, hoy: Dia) {
  return [`Nuevo gasto de ${persona}.`, ...(d.monto ? [`Monto: ${montoTexto(d.monto)}.`] : []), `Categoría: ${CAT_LABEL[d.categoria] ?? d.categoria}.`, ...(d.descripcion ? [`Detalle: ${d.descripcion}.`] : []), `Fecha: ${fechaCorta(d.fecha, hoy)}.`, "¿Lo guardo?"]
}
export function lecturaTurno(d: TurnoData, persona: string, hoy: Dia) {
  return [`Nuevo turno de ${persona}.`, ...(d.medico ? [`Con: ${d.medico}.`] : []), ...(d.fecha ? [`Día: ${fechaCorta(d.fecha, hoy)}.`] : []), ...(d.hora ? [`Hora: ${d.hora}.`] : []), "¿Lo guardo?"]
}
