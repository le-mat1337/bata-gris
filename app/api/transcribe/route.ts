import OpenAI from "openai"
import { NextResponse } from "next/server"

// ESTA LÍNEA ES NUEVA Y CRÍTICA PARA DEPURAR
console.log(
  "Valor de OPENAI_API_KEY al inicializar OpenAI:",
  process.env.OPENAI_API_KEY ? "Cargada" : "No cargada",
  process.env.OPENAI_API_KEY ? process.env.OPENAI_API_KEY.substring(0, 5) + "..." : "N/A",
)

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

if (!process.env.OPENAI_API_KEY) {
  console.error("❌ OPENAI_API_KEY no está configurada en .env.local")
  throw new Error("La clave API de OpenAI no está configurada. Por favor, revisa tu archivo .env.local.")
}

export async function POST(request: Request) {
  // ESTA LÍNEA YA ESTABA, PERO LA DEJO PARA QUE VEAS QUE ES PARTE DEL CÓDIGO
  console.log(
    "Valor de OPENAI_API_KEY en el servidor (dentro de POST):",
    process.env.OPENAI_API_KEY ? "Cargada" : "No cargada",
    process.env.OPENAI_API_KEY ? process.env.OPENAI_API_KEY.substring(0, 5) + "..." : "",
  )
  try {
    const formData = await request.formData()
    // CAMBIO CLAVE AQUÍ: formData.get("audio") en lugar de "file"
    const file = formData.get("audio") as Blob

    if (!file) {
      return NextResponse.json({ error: "File blob is required." }, { status: 400 })
    }

    const buffer = await file.arrayBuffer()

    const transcription = await openai.audio.transcriptions.create({
      file: new File([buffer], "audio.webm", { type: "audio/webm" }),
      model: "whisper-1",
      language: "es",
      prompt:
        "Esta es una consulta médica entre doctor y paciente. El paciente puede usar términos coloquiales como 'dolor de panza', 'mareos', 'falta de aire'. Incluye términos médicos, síntomas, diagnósticos y tratamientos. Transcribe exactamente lo que se dice, incluyendo expresiones coloquiales.",
    })

    return NextResponse.json({ transcription: transcription.text }, { status: 200 })
  } catch (error) {
    // MEJORAS EN EL REGISTRO DE ERRORES AQUÍ
    console.error("Error processing transcription:", error instanceof Error ? error.message : error)
    if (error instanceof Response) {
      // Si el error es una respuesta HTTP (ej. de la API de OpenAI)
      try {
        const errorBody = await error.json()
        console.error("Error response status:", error.status)
        console.error("Error response body:", errorBody)
        return NextResponse.json(
          { error: errorBody.error?.message || "Failed to process transcription" },
          { status: error.status },
        )
      } catch (jsonError) {
        console.error("Could not parse error response body:", jsonError)
        return NextResponse.json(
          { error: "Failed to process transcription (unparseable error)" },
          { status: error.status },
        )
      }
    } else if (error instanceof Error) {
      // Si es un error de JavaScript estándar
      console.error("Full error object:", error)
      return NextResponse.json({ error: error.message || "Failed to process transcription" }, { status: 500 })
    } else {
      // Para otros tipos de errores desconocidos
      return NextResponse.json({ error: "Failed to process transcription (unknown error)" }, { status: 500 })
    }
  }
}
