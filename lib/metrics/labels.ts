import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import { specialtyText } from "./specialties"

/**
 * Presentación de los rótulos que arma la base en español (metrics_block, metrics_cohort; ADR-042). La base
 * los usa a la vez como clave y como rótulo, así que se guardan y se comparan tal cual; solo se traducen al
 * mostrarlos. Las especialidades del catálogo se muestran con su mapa por idioma (specialties.ts). Lo que no está
 * en ninguno de los dos (diagnósticos escritos, textos históricos) se muestra como llegó.
 */
const FIXED = {
  Indicado: "followUpIndicated",
  "No requerido": "followUpNotRequired",
  "Sin informar": "notReported",
  "Con cobertura": "withCoverage",
  "Sin cobertura": "withoutCoverage",
  "No informada": "notRecordedFeminine",
  "No informado": "notRecorded",
  "Primera consulta": "firstVisit",
  Reconsulta: "returnVisit",
  Anónima: "anonymous",
  "Sin especificar": "unspecified",
  OTRA: "otherSpecialty",
  Desconocida: "unknown",
  // Género administrativo: la base devuelve el código.
  female: "female",
  male: "male",
  non_binary: "nonBinary",
  other: "otherGender",
  unknown: "notRecorded",
} as const

/** Rótulo de una fila de cualquier bloque salvo diagnósticos: categorías fijas, rangos de edad y especialidades. */
export function storedLabel(label: string, t: Translator<"metrics">, locale: AppLocale) {
  if (Object.hasOwn(FIXED, label)) return t(`labels.${FIXED[label as keyof typeof FIXED]}`)
  const range = /^(\d+)–(\d+) años$/.exec(label)
  if (range) return t("labels.ageRange", { from: range[1], to: range[2] })
  const from = /^(\d+) años o más$/.exec(label)
  if (from) return t("labels.ageFrom", { from: from[1] })
  const historical = /^(.*) \(histórica, pendiente de normalización\)$/s.exec(label)
  if (historical) return t("labels.historicalSpecialty", { name: historical[1] })
  return specialtyText(label, locale)
}

/** Rótulo de un diagnóstico («descripción · Verificado: …»): la descripción queda como se escribió. */
export function diagnosisLabel(label: string, t: Translator<"metrics">) {
  const name = label.replace(/\s*·\s*Sin código$/, "")
  const verified = /^(.*) · Verificado: (.*)$/s.exec(name)
  if (verified) return t("labels.verifiedCode", { name: verified[1], code: verified[2] })
  const manual = /^(.*) · Código manual \(([^)]*)\): (.*)$/s.exec(name)
  if (manual) return t("labels.manualCode", { name: manual[1], state: manual[2], code: manual[3] })
  return name
}
