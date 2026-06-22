import type { CampoClinico, ClinicalAnalysis, StructuredClinicalData } from "@/lib/schemas/clinical-analysis"
import type { SectionKey } from "@/lib/schemas/clinical-validation"

/**
 * Serialización en TEXTO PLANO del contenido original de cada sección del
 * análisis IA. Módulo puro (sin JSX ni dependencias de UI): lo comparten la
 * pantalla de validación (valor inicial del textarea al "Editar"), la vista
 * validada y la generación server-side del informe PDF (Sesión 10).
 *
 * El copy respeta docs/AI_GUARDRAILS.md: "no_informado" se muestra como
 * información faltante (nunca "niega"/"ausente"); CIE-10 siempre "a verificar";
 * triage siempre "orientativo"; diferenciales nunca como diagnóstico cerrado.
 */

export const MISSING_SUFFIX = "no informado — información faltante, indagar antes de cualquier conducta"

export const FIELD_LABELS: Record<keyof Omit<StructuredClinicalData, "signosVitales" | "datosContextuales">, string> = {
  motivoConsulta: "Motivo de consulta",
  sintomas: "Síntomas",
  alergias: "Alergias",
  medicacionActual: "Medicación actual",
  antecedentesPersonales: "Antecedentes personales",
  antecedentesFamiliares: "Antecedentes familiares",
  antecedentesQuirurgicos: "Antecedentes quirúrgicos",
  habitosToxicos: "Hábitos tóxicos",
}

export const VITAL_LABELS: Record<string, string> = {
  temperatura: "Temperatura",
  frecuenciaCardiaca: "Frecuencia cardíaca",
  presionArterial: "Presión arterial",
  saturacionOxigeno: "Saturación de oxígeno",
}

function campoToText(label: string, campo: CampoClinico<string | string[]>): string {
  if (campo.estado === "no_informado") return `${label}: ${MISSING_SUFFIX}`
  if (campo.estado === "negado_explicitamente") return `${label}: negado explícitamente por el paciente`
  const valor = Array.isArray(campo.valor) ? campo.valor.join("; ") : campo.valor
  return `${label}: ${valor || "—"}`
}

/**
 * Representación en texto plano del contenido original (tal como lo generó la
 * IA) de una sección. Para secciones aceptadas por el médico, `final` == este
 * original, así que el informe PDF reutiliza esta misma serialización.
 */
export function sectionOriginalToText(sectionKey: SectionKey, analysis: ClinicalAnalysis): string {
  const output = analysis.analysis
  switch (sectionKey) {
    case "resumenClinico":
      return output.resumenClinico
    case "datosClinicosEstructurados": {
      const sd = analysis.structuredData
      const lines = (Object.keys(FIELD_LABELS) as Array<keyof typeof FIELD_LABELS>).map((key) =>
        campoToText(FIELD_LABELS[key], sd[key]),
      )
      if (sd.signosVitales.estado === "informado") {
        const vitales = Object.entries(sd.signosVitales.valor)
          .filter(([, v]) => v)
          .map(([k, v]) => `${VITAL_LABELS[k] ?? k}: ${v}`)
          .join("; ")
        lines.push(`Signos vitales: ${vitales || "—"}`)
      } else if (sd.signosVitales.estado === "negado_explicitamente") {
        lines.push("Signos vitales: referidos como no tomados durante la consulta")
      } else {
        lines.push(`Signos vitales: ${MISSING_SUFFIX}`)
      }
      const ctx = sd.datosContextuales
      lines.push(ctx.edadMencionada ? `Edad mencionada: ${ctx.edadMencionada}` : `Edad: ${MISSING_SUFFIX}`)
      lines.push(ctx.generoMencionado ? `Género mencionado: ${ctx.generoMencionado}` : `Género: ${MISSING_SUFFIX}`)
      lines.push(
        ctx.embarazoMencionado === "informado"
          ? "Embarazo: mencionado en la consulta"
          : ctx.embarazoMencionado === "negado_explicitamente"
            ? "Embarazo: negado explícitamente por el paciente"
            : `Embarazo: ${MISSING_SUFFIX}`,
      )
      return lines.join("\n")
    }
    case "triage": {
      const { triage } = output
      const lines = [
        `Nivel orientativo: ${triage.nivel} (score ${triage.scoreNumerico}/4)`,
        `Fundamento: ${triage.fundamento}`,
      ]
      if (triage.redFlags.length > 0) {
        lines.push("Red flags:")
        lines.push(...triage.redFlags.map((flag) => `- ${flag}`))
      }
      return lines.join("\n")
    }
    case "diagnosticosDiferenciales":
      return output.diagnosticosDiferenciales
        .map((dx, i) => {
          const lines = [
            `${i + 1}. ${dx.nombre} (probabilidad ${dx.probabilidad}${dx.cie10 ? `; CIE-10 a verificar: ${dx.cie10}` : ""})`,
            `   Fundamento: ${dx.fundamento}`,
          ]
          if (dx.evidenciaAFavor.length > 0) lines.push(`   A favor: ${dx.evidenciaAFavor.join("; ")}`)
          if (dx.evidenciaEnContra.length > 0) lines.push(`   En contra / datos faltantes: ${dx.evidenciaEnContra.join("; ")}`)
          return lines.join("\n")
        })
        .join("\n\n")
    case "pautasAlarma":
      return output.pautasAlarma.map((item) => `- ${item}`).join("\n")
    case "preguntasFaltantes":
      return output.preguntasFaltantes.map((item) => `- ${item}`).join("\n")
    case "sugerenciasMedicas":
      return output.sugerenciasMedicas.map((item) => `- ${item}`).join("\n")
    case "limitaciones":
      return output.limitaciones.map((item) => `- ${item}`).join("\n")
    case "disclaimer":
      return output.disclaimer
  }
}
