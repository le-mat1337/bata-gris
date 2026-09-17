import { NextResponse, type NextRequest } from "next/server"
import { generateObject } from "ai"
import { openai } from "@ai-sdk/openai"
import { createClient } from "@/lib/supabase/server"
import { clinicalSummaryGenerationSchema, transcriptToSummarizeSchema } from "@/lib/schemas/clinical-summary"
import {
  CLINICAL_SUMMARY_MODEL,
  buildClinicalSummaryPrompt,
} from "@/lib/prompts/clinical-summary.v1"

/**
 * Resumen clínico asistido por IA (Sesión 8 — minimización legal).
 *
 * Convierte una transcripción EFÍMERA en un resumen clínico NO literal que el
 * médico edita y confirma. NO PERSISTE NADA: ni la transcripción, ni el
 * resumen. La persistencia ocurre recién cuando el médico confirma el resumen
 * (PATCH /api/consultations/[id]/summary).
 *
 * Reglas:
 * - Sesión obligatoria; cliente con sesión, NUNCA service role.
 * - Recibe SOLO { transcript } (Zod estricto). Esa transcripción es efímera.
 * - A OpenAI viaja únicamente el texto a resumir.
 * - Sin PHI en logs ni audit log: NUNCA se loguea la transcripción ni el
 *   resumen; solo códigos/estado/operación.
 * - El resumen generado NO queda guardado: siempre pasa por la confirmación
 *   del médico en la UI.
 */

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }
    const parsed = transcriptToSummarizeSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 })
    }

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        {
          error:
            "El resumen asistido no está disponible en este momento. Podés redactar y confirmar el resumen clínico manualmente.",
        },
        { status: 503 },
      )
    }

    const { system, prompt } = buildClinicalSummaryPrompt(parsed.data.transcript)

    let generated: unknown
    try {
      const result = await generateObject({
        model: openai(CLINICAL_SUMMARY_MODEL),
        schema: clinicalSummaryGenerationSchema,
        system,
        prompt,
        temperature: 0.2,
      })
      generated = result.object
    } catch (error) {
      console.error("[api/clinical-summary] generation failed", {
        name: error instanceof Error ? error.name : "unknown",
      })
      return NextResponse.json({ error: "No se pudo generar el resumen clínico" }, { status: 502 })
    }

    const validated = clinicalSummaryGenerationSchema.safeParse(generated)
    if (!validated.success) {
      console.error("[api/clinical-summary] output schema validation failed")
      return NextResponse.json({ error: "No se pudo generar el resumen clínico" }, { status: 502 })
    }

    return NextResponse.json({ clinicalSummary: validated.data.clinicalSummary })
  } catch (error) {
    console.error("[api/clinical-summary] POST failed", {
      name: error instanceof Error ? error.name : "unknown",
    })
    return NextResponse.json({ error: "Error interno" }, { status: 500 })
  }
}
