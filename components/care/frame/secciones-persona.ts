import { BellRing, CalendarDays, ClipboardList, FlaskConical, Pill, Users, type LucideIcon } from "lucide-react"
import type { Seccion } from "@/lib/care/secciones"

// Secciones de una persona (rework L7). Desde L9 (mockup 23) se listan en el menú lateral bajo su nombre, en la
// tira de pestañas del celular y en «Todo sobre», siempre en este orden. Sus textos están en
// messages/*/careShell.json (`sections.<slug>.label`, `.short` y `.sub`).
export type SeccionPersona = "medicacion" | "indicaciones" | "turnos" | "tramites" | "habitos" | "integrantes"
export const SECCIONES_PERSONA: { slug: SeccionPersona; seccion: Seccion; Icon: LucideIcon }[] = [
  { slug: "medicacion", seccion: "medicacion", Icon: Pill },
  { slug: "indicaciones", seccion: "medicacion", Icon: ClipboardList },
  { slug: "turnos", seccion: "turnos", Icon: CalendarDays },
  { slug: "tramites", seccion: "tramites", Icon: FlaskConical },
  { slug: "habitos", seccion: "habitos", Icon: BellRing },
  { slug: "integrantes", seccion: "integrantes", Icon: Users },
]
