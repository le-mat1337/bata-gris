import OpenAI from "openai"
import { NextResponse } from "next/server"
import { audioExtension, MAX_AUDIO_BYTES, MAX_MULTIPART_BYTES } from "@/lib/audio"
import { createClient } from "@/lib/supabase/server"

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

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return json({ error: "No autenticado" }, 401)
    }

    const declared = Number(request.headers.get("content-length"))
    if (declared > MAX_MULTIPART_BYTES) return json({ error: "Audio demasiado grande" }, 413)
    // Acotar también requests sin Content-Length antes de parsear multipart.
    const reader = request.body?.getReader()
    if (!reader) return json({ error: "Falta el audio" }, 400)
    const chunks: Uint8Array[] = []
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_MULTIPART_BYTES) {
        await reader.cancel()
        return json({ error: "Audio demasiado grande" }, 413)
      }
      chunks.push(value)
    }
    let formData: FormData
    try {
      formData = await new Response(Buffer.concat(chunks), {
        headers: { "Content-Type": request.headers.get("content-type") ?? "" },
      }).formData()
    } catch {
      return json({ error: "Envío de audio inválido" }, 400)
    }
    const file = formData.get("audio")
    if (!(file instanceof File) || file.size === 0)
      return json({ error: "Falta el audio a transcribir" }, 400)
    if (file.size > MAX_AUDIO_BYTES) return json({ error: "Audio demasiado grande" }, 413)
    const extension = audioExtension(file.type)
    if (!extension || file.name.split(".").pop()?.toLowerCase() !== extension)
      return json({ error: "Formato de audio incompatible" }, 415)
    if (!process.env.OPENAI_API_KEY)
      return json({ error: "El servicio de transcripción no está disponible. Podés reintentar." }, 503)

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 80000 })
    const buffer = await file.arrayBuffer()

    const transcription = await openai.audio.transcriptions.create({
      file: new File([buffer], `audio.${extension}`, { type: file.type.split(";", 1)[0].trim().toLowerCase() }),
      model: "gpt-4o-transcribe",
      language: "es",
      prompt:
        "Consulta médica entre un profesional y un paciente en Argentina (español rioplatense). El paciente puede usar voseo y términos coloquiales: 'me duele la panza', 'estoy descompuesto', 'me agito', 'tengo puntadas', 'mareos', 'falta de aire', 'pinchazos'. Aparecen términos médicos, síntomas, antecedentes, medicación y estudios. Transcribí literalmente lo que se dice, respetando las expresiones coloquiales y sin corregir ni completar lo que el hablante no dijo.",
    })

    return json({ transcription: transcription.text })
  } catch (error) {
    const status = error instanceof OpenAI.APIError ? error.status : null
    console.error("[api/transcriptions] POST failed", {
      name: error instanceof Error ? error.name : "unknown",
      status,
    })
    return json({ error: "No se pudo transcribir el audio" }, status === 400 ? 422 : 503)
  }
}
