import { TRIAGE, type Priority } from "@/lib/voice/contracts"
import type { Translator } from "@/lib/i18n/types"

/** Prioridad orientativa en la interfaz (rework L0). Los colores salen de los tokens --priority-* de
 *  app/globals.css vía data-level; las clases de TRIAGE en contracts.ts ya no se usan para pintar.
 *  Las etiquetas (C-05, texto exacto) salen de messages/<idioma>/voice.json por número (ADR-042). */
export type PriorityLevel = Priority | null

export const PRIORITY_LEVELS = (Object.keys(TRIAGE).map(Number) as Priority[]).sort((a, b) => a - b)

export function priorityKey(level: PriorityLevel): string {
  return level ? String(level) : "none"
}

export function priorityLabel(level: PriorityLevel, t: Translator<"voice">): string {
  return level ? t(`priority.levels.level${level}`) : t("priority.none")
}

export const priorityColor = (level: Priority, t: Translator<"voice">) => t(`priority.colors.level${level}`)

/** Tiempo de referencia de la escala: solo en la ayuda, nunca como espera indicada (C-05). */
export const priorityReference = (level: Priority, t: Translator<"voice">) => t(`priority.references.level${level}`)
