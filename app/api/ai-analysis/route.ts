import { type NextRequest, NextResponse } from "next/server"
import { generateObject } from "ai"
import { openai } from "@ai-sdk/openai"
import { z } from "zod"

const medicalAnalysisSchema = z.object({
  diagnosticos: z.array(
    z.object({
      nombre: z.string(),
      codigoCIE10: z.string(),
      probabilidad: z.number(),
      descripcion: z.string(),
      fundamento: z.string(),
    }),
  ),
  tratamiento: z.object({
    medicamentos: z.array(
      z.object({
        nombre: z.string(),
        dosis: z.string(),
        frecuencia: z.string(),
        duracion: z.string(),
        via: z.string(),
        indicacion: z.string(),
      }),
    ),
    medidas: z.array(z.string()),
  }),
  estudios: z.array(
    z.object({
      nombre: z.string(),
      justificacion: z.string(),
      urgencia: z.enum(["baja", "media", "alta"]),
    }),
  ),
  seguimiento: z.object({
    proximaCita: z.string(),
    signosAlarma: z.array(z.string()),
  }),
})

export async function POST(request: NextRequest) {
  try {
    const { structuredData } = await request.json()

    const prompt = `
Como médico especialista, analiza la siguiente información de consulta médica y proporciona:

INFORMACIÓN DEL PACIENTE:
- Motivo de consulta: ${structuredData.motivoConsulta}
- Antecedentes personales: ${structuredData.antecedentesPersonales}
- Antecedentes familiares: ${structuredData.antecedentesFamiliares}
- Síntomas: ${JSON.stringify(structuredData.sintomas)}
- Examen físico: ${JSON.stringify(structuredData.examenFisico)}
- Alergias: ${structuredData.alergias || "no informa"}
- Medicamentos actuales: ${structuredData.medicamentosActuales || "no informa"}

INSTRUCCIONES:
1. Proporciona hasta 3 diagnósticos diferenciales con códigos CIE-10
2. Sugiere tratamiento farmacológico y no farmacológico apropiado
3. Recomienda estudios complementarios si son necesarios
4. Establece plan de seguimiento y signos de alarma

IMPORTANTE SOBRE CAMPOS FALTANTES:
- Si un campo dice "no informa", significa que NO se mencionó en el interrogatorio
- "No informa" NUNCA equivale a negación ni ausencia: "no informa alergias" NO significa "sin alergias conocidas" y "no informa medicación" NO significa "no toma medicación"
- Tratá todo campo "no informa" como información faltante: marcalo explícitamente como riesgo/limitación e indicá que debe indagarse antes de cualquier conducta
- NO hagas sugerencias farmacológicas si las alergias o la medicación actual no fueron informadas
- Siempre mencionar en el análisis cuando falte información relevante

FORMATO DE RESPUESTA:
- Usa terminología médica precisa
- Incluye probabilidades realistas
- Considera diagnósticos diferenciales
- Este análisis requiere validación médica profesional
`

    const result = await generateObject({
      model: openai("gpt-4o"),
      schema: medicalAnalysisSchema,
      prompt,
    })

    return NextResponse.json(result.object)
  } catch (error) {
    console.error("AI Analysis error:", error)
    return NextResponse.json({ error: "Error generating AI analysis" }, { status: 500 })
  }
}
