import OpenAI from "openai"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

/**
 * Transcripción de audio (Sesión 5). Reemplaza al legacy /api/transcribe.
 *
 * Reglas:
 * - Exige sesión (como todo endpoint; ver docs/ARCHITECTURE.md).
 * - El audio viaja browser → acá → OpenAI y se descarta: NO se persiste.
 * - La transcripción se devuelve al cliente; la persistencia ocurre recién
 *   cuando el médico la confirma (PATCH /api/consultations/[id]/transcription).
 * - Sin PHI en logs: ni audio, ni transcripción, ni cuerpos de error de
 *   terceros (pueden ecoar contenido). Solo códigos/estados.
 */

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 })
    }

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: "OPENAI_API_KEY no está configurada en el servidor. Completá .env.local para transcribir." },
        { status: 503 },
      )
    }

    const formData = await request.formData()
    const file = formData.get("audio")
    if (!(file instanceof Blob) || file.size === 0) {
      return NextResponse.json({ error: "Falta el audio a transcribir" }, { status: 400 })
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    const buffer = await file.arrayBuffer()

    const transcription = await openai.audio.transcriptions.create({
      file: new File([buffer], "audio.webm", { type: "audio/webm" }),
      model: "whisper-1",
      language: "es",
      prompt:
        "Esta es una consulta médica entre doctor y paciente. El paciente puede usar términos coloquiales como 'dolor de panza', 'mareos', 'falta de aire'. Incluye términos médicos, síntomas, diagnósticos y tratamientos. Transcribe exactamente lo que se dice, incluyendo expresiones coloquiales.",
    })

    return NextResponse.json({ transcription: transcription.text })
  } catch (error) {
    const status = error instanceof OpenAI.APIError ? error.status : null
    console.error("[api/transcriptions] POST failed", {
      name: error instanceof Error ? error.name : "unknown",
      status,
    })
    return NextResponse.json({ error: "No se pudo transcribir el audio" }, { status: 500 })
  }
}
