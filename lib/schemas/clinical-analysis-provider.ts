import { z } from "zod"
import {
  campoClinicoSchema,
  clinicalAnalysisGenerationSchema,
  clinicalAnalysisOutputSchema,
  structuredClinicalDataSchema,
} from "./clinical-analysis"

// Structured Outputs exige todas las propiedades presentes. Los campos opcionales
// del contrato persistido viajan como null y se omiten antes de validarlo/guardarlo.
// No se relajan estados clínicos, literales, límites ni objetos estrictos.
export const clinicalAnalysisProviderSchema = z.object({
  structuredData: structuredClinicalDataSchema.extend({
    signosVitales: campoClinicoSchema(z.object({
      temperatura: z.string().nullable(),
      frecuenciaCardiaca: z.string().nullable(),
      presionArterial: z.string().nullable(),
      saturacionOxigeno: z.string().nullable(),
    }).strict()),
  }),
  analysis: clinicalAnalysisOutputSchema.extend({
    diagnosticosDiferenciales: z.array(
      clinicalAnalysisOutputSchema.shape.diagnosticosDiferenciales.element.extend({
        cie10: z.string().nullable(),
      }),
    ),
  }),
}).strict()

export function normalizeClinicalAnalysisGeneration(value: z.infer<typeof clinicalAnalysisProviderSchema>) {
  const vitalSigns = value.structuredData.signosVitales
  return clinicalAnalysisGenerationSchema.parse({
    structuredData: {
      ...value.structuredData,
      signosVitales: vitalSigns.estado === "informado"
        ? { estado: "informado", valor: Object.fromEntries(
          Object.entries(vitalSigns.valor).filter(([, entry]) => entry !== null),
        ) }
        : vitalSigns,
    },
    analysis: {
      ...value.analysis,
      diagnosticosDiferenciales: value.analysis.diagnosticosDiferenciales.map(({ cie10, ...rest }) =>
        cie10 === null ? rest : { ...rest, cie10 },
      ),
    },
  })
}
