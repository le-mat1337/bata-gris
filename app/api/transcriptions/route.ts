import OpenAI from "openai"
import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const SUPPORTED_AUDIO_TYPES = {
  "audio/mp4": "mp4",
  "audio/webm": "webm",
} as const

/**
 * Transcripción de audio (Sesión 5). Reemplaza al legacy /api/transcribe.
 *
 * Reglas:
 * - Exige sesión (como todo endpoint; ver docs/ARCHITECTURE.md).
 * - El audio viaja browser → acá → OpenAI y se descarta: NO se persiste.
 * - La transcripción se devuelve al cliente y es EFÍMERA: NO se persiste
 *   (minimización legal, Sesión 8). Solo sirve para que el médico redacte el
 *   resumen clínico, que se confirma vía PATCH /api/consultations/[id]/summary.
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

    const mimeType = file.type.split(";", 1)[0].toLowerCase()
    const extension = SUPPORTED_AUDIO_TYPES[mimeType as keyof typeof SUPPORTED_AUDIO_TYPES]
    if (!extension) {
      return NextResponse.json(
        { error: "El formato de audio generado por el navegador no es compatible" },
        { status: 415 },
      )
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    const buffer = await file.arrayBuffer()

    const transcription = await openai.audio.transcriptions.create({
      file: new File([buffer], `audio.${extension}`, { type: mimeType }),
      model: "gpt-4o-transcribe",
      language: "es",
      prompt:
        "Consulta médica entre un profesional y un paciente en Argentina (español rioplatense). El paciente puede usar voseo y términos coloquiales: 'me duele la panza', 'estoy descompuesto', 'me agito', 'tengo puntadas', 'mareos', 'falta de aire', 'pinchazos'. Aparecen términos médicos, síntomas, antecedentes, medicación y estudios. Transcribí literalmente lo que se dice, respetando las expresiones coloquiales y sin corregir ni completar lo que el hablante no dijo.",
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
