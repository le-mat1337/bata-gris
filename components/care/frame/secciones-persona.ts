import { BellRing, CalendarDays, ClipboardList, FlaskConical, Pill, Users, type LucideIcon } from "lucide-react"
import type { Seccion } from "@/lib/care/secciones"

// Secciones de una persona (rework L7). Desde L9 (mockup 23) se listan en el menú lateral bajo su nombre, en la
// tira de pestañas del celular y en «Todo sobre», siempre en este orden.
export type SeccionPersona = "medicacion" | "indicaciones" | "turnos" | "tramites" | "habitos" | "integrantes"
export const SECCIONES_PERSONA: { slug: SeccionPersona; seccion: Seccion; label: string; corto: string; sub: string; Icon: LucideIcon }[] = [
  { slug: "medicacion", seccion: "medicacion", label: "Medicación", corto: "Medicación", sub: "Lo que toma y cómo", Icon: Pill },
  { slug: "indicaciones", seccion: "medicacion", label: "Indicaciones", corto: "Indicaciones", sub: "Lo que indicó el médico", Icon: ClipboardList },
  { slug: "turnos", seccion: "turnos", label: "Turnos y médicos", corto: "Turnos y médicos", sub: "Turnos y contactos", Icon: CalendarDays },
  { slug: "tramites", seccion: "tramites", label: "Trámites y estudios", corto: "Trámites", sub: "Estudios, controles y trámites", Icon: FlaskConical },
  { slug: "habitos", seccion: "habitos", label: "Hábitos y avisos", corto: "Hábitos y avisos", sub: "Registro del día y recordatorios", Icon: BellRing },
  { slug: "integrantes", seccion: "integrantes", label: "Integrantes", corto: "Integrantes", sub: "Quiénes cuidan y quién se ocupa", Icon: Users },
]
