// CU-10: relación entre los médicos de «Turnos y médicos» (ítems `medico` del círculo) y el profesional
// declarado en medicación e indicaciones (CU-02, texto libre que no cambia). Se comparan nombres
// normalizados: sin acentos, sin mayúsculas, sin «Dr./Dra.» y con espacios simples. No se adivina:
// «Sosa» y «Pablo Sosa» son personas distintas para la aplicación.
const TITULO = /^(dra?|doctora?|lic|licenciada?)(\.\s*|\s+)/

export function normalizarNombre(nombre: string | null | undefined) {
  let n = (nombre ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
  while (TITULO.test(n)) n = n.replace(TITULO, "").trim()
  return n
}
export const mismoMedico = (a: string | null | undefined, b: string | null | undefined) => {
  const x = normalizarNombre(a)
  return x !== "" && x === normalizarNombre(b)
}
/** Opciones para «Médico que lo indicó»: primero los del círculo, sin repetir variantes del mismo nombre. */
export function opcionesMedicos(delCirculo: string[], declarados: (string | null | undefined)[]) {
  const vistos = new Set<string>()
  const out: string[] = []
  for (const nombre of [...delCirculo, ...declarados]) {
    const clave = normalizarNombre(nombre)
    if (!clave || vistos.has(clave)) continue
    vistos.add(clave)
    out.push((nombre ?? "").trim())
  }
  return out
}
type ConProfesional = { current: { content: { professional?: string | null } } }
export const indicacionesDe = <T extends ConProfesional>(medico: string, records: T[]) => records.filter((r) => mismoMedico(medico, r.current.content.professional))
export const esNuevoMedico = (nombre: string, delCirculo: string[]) => normalizarNombre(nombre) !== "" && !delCirculo.some((d) => mismoMedico(d, nombre))
