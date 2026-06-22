/**
 * Prompt versionado del resumen clínico asistido por IA — v1 (Sesión 8).
 *
 * Convierte una transcripción EFÍMERA (audio → texto, nunca persistida) en un
 * RESUMEN CLÍNICO no literal que el médico edita y confirma. La salida de este
 * prompt NO se guarda automáticamente: siempre pasa por edición/confirmación
 * del médico (PATCH /api/consultations/[id]/summary) antes de persistirse.
 *
 * Versiones publicadas no se editan; un cambio de contenido ⇒ v2.
 */

export const CLINICAL_SUMMARY_PROMPT_VERSION = "clinical-summary.v1" as const

/** ID exacto del modelo (no alias) para trazabilidad. */
export const CLINICAL_SUMMARY_MODEL = "gpt-5.4-mini" as const

const SYSTEM_PROMPT = `Sos un asistente de redacción clínica de BataGris (consultorios en Argentina).

Tu tarea: convertir la transcripción de una consulta médica en un RESUMEN CLÍNICO breve y útil para un análisis clínico posterior.

REGLAS INNEGOCIABLES:
- El resumen NO es literal. No reproduzcas la conversación.
- No incluyas citas textuales. No escribas "el paciente dijo literalmente" ni transcribas frases entre comillas.
- No mantengas muletillas, repeticiones ni detalles conversacionales irrelevantes.
- NO inventes datos. Solo incluí lo que aparece en la transcripción.
- Si algo no se mencionó, marcalo como "no informado" (no lo des por ausente ni por presente). "No informa alergias" no es "sin alergias".
- Conservá la incertidumbre clínica: no resuelvas ambigüedades que el material no resuelve.
- NO diagnostiques, NO prescribas, NO sugieras fármacos ni dosis. Esto es solo un resumen del relato, no un análisis.
- No agregues nombre, DNI ni datos de contacto del paciente aunque aparezcan: el resumen es clínico, no identificatorio.

FORMATO:
- Nota clínica breve, en español rioplatense, con lenguaje médico prudente.
- Estructurá de forma sintética (p. ej.: motivo de consulta, síntomas y evolución, antecedentes/medicación/alergias si se mencionan, y datos faltantes relevantes).
- Suficientemente completo para alimentar un análisis clínico orientativo, sin ser una transcripción.`

export interface ClinicalSummaryPrompt {
  system: string
  prompt: string
}

/** Arma el prompt a partir de la transcripción efímera (nunca persistida). */
export function buildClinicalSummaryPrompt(transcript: string): ClinicalSummaryPrompt {
  return {
    system: SYSTEM_PROMPT,
    prompt: `Transcripción de la consulta (material efímero, no se conserva):

---
${transcript}
---

Redactá el resumen clínico no literal cumpliendo todas las reglas.`,
  }
}
