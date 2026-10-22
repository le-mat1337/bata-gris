import { TRIAGE, type Priority } from "@/lib/voice/contracts"

/** Prioridad orientativa en la interfaz (rework L0). Los colores salen de los tokens --priority-* de
 *  app/globals.css vía data-level; las clases de TRIAGE en contracts.ts ya no se usan para pintar. */
export type PriorityLevel = Priority | null

export const PRIORITY_LEVELS = (Object.keys(TRIAGE).map(Number) as Priority[]).sort((a, b) => a - b)
export const NO_PRIORITY_LABEL = "Información insuficiente"

export function priorityKey(level: PriorityLevel): string {
  return level ? String(level) : "none"
}

export function priorityLabel(level: PriorityLevel): string {
  return level ? TRIAGE[level].label : NO_PRIORITY_LABEL
}
