// Presentación de datos del paciente en la interfaz (rework L2). El dato guardado no cambia.
import { countryName } from "@/lib/patients/countries"

type DocumentFields = { dni?: string | null; document_type?: string | null; document_country?: string | null }

/** «DNI 30.123.456»; otros documentos y países se muestran como se guardaron. Sin tipo conocido (undefined) se asume DNI, como en Inicio. */
export function patientDocument(p: DocumentFields) {
  if (!p.dni) return "Documento no informado"
  const type = p.document_type === undefined ? "dni" : p.document_type
  const label = type === "passport" ? "Pasaporte" : type === "other" ? "Otro documento" : type === "dni" ? "DNI" : "Documento"
  const argentine = type === "dni" && (!p.document_country || p.document_country === "AR")
  const number = argentine && /^\d{7,8}$/.test(p.dni) ? p.dni.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : p.dni
  const country = p.document_country && p.document_country !== "AR" ? ` · ${countryName(p.document_country)}` : ""
  return `${label} ${number}${country}`
}

/** El documento se guarda sin puntos: una búsqueda numérica los quita para que «30.123» encuentre «30123456». */
export function searchQuery(query: string) {
  return /^[\d.\s-]+$/.test(query.trim()) ? query.replace(/[.\s-]/g, "") : query
}

/** Fecha de calendario en palabras: «1 de enero de 1986». */
export function dayInWords(day: string) {
  return new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(day + "T12:00:00Z"),
  )
}

/** «Iniciada hoy, 23:35», «Confirmada ayer», «Iniciada el 21 oct 2026» a partir de consultationDate. */
export function whenLabel(prefix: string, relative: string) {
  if (/^Hoy/.test(relative)) return `${prefix} ${relative.replace(/^Hoy/, "hoy")}`
  if (relative === "Ayer") return `${prefix} ayer`
  if (relative === "Fecha no registrada") return relative
  return `${prefix} el ${relative}`
}

/** Fecha y hora en palabras en la zona del hospital: «22 de octubre de 2026, 03:20». */
export function momentInWords(value: string) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Tucuman",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value))
}
