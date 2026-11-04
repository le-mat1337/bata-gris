import { Building2, Hand, Handshake, House, Lock, Scale, Stethoscope, type LucideIcon } from "lucide-react"

// Íconos en lila de la landing (en la maqueta eran emojis, que cambian según el teléfono).
const ICONOS: Record<string, LucideIcon> = {
  profesional: Stethoscope,
  familia: House,
  empresa: Building2,
  cifrado: Lock,
  ia: Handshake,
  sesgos: Scale,
  decision: Hand,
}

export function IconoWeb({ nombre }: { nombre: string }) {
  const Icono = ICONOS[nombre] ?? Hand
  return <Icono aria-hidden="true" />
}
