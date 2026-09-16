import { audioExtension, MAX_AUDIO_BYTES } from "./audio"

/** Audio y transcripción exclusivamente en memoria (ADR-017). Sin reintentos automáticos. */
export async function transcribeAudio(audioBlob: Blob, signal?: AbortSignal): Promise<string> {
  const extension = audioExtension(audioBlob.type)
  if (!extension) throw new Error("Formato de audio no compatible. Podés usar Escribir consulta.")
  if (!audioBlob.size || audioBlob.size > MAX_AUDIO_BYTES)
    throw new Error("El audio debe contener datos y ocupar como máximo 4 MB. Podés usar Escribir consulta.")
  const formData = new FormData()
  formData.append("audio", audioBlob, `consulta.${extension}`)
  let response: Response
  try {
    response = await fetch("/api/transcriptions", {
      method: "POST",
      body: formData,
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000),
    })
  } catch {
    throw new Error(
      "No llegó la transcripción. Revisá la conexión y reintentá. El audio sigue en esta pestaña.",
    )
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: "Tu sesión venció. El audio sigue en esta pestaña, pero se perderá si salís para ingresar de nuevo.",
      413: "El audio supera el límite de envío de 4 MB. Podés usar Escribir consulta.",
      415: "El servicio no admite este formato de audio. Podés usar Escribir consulta.",
      422: "No se pudo interpretar el audio. Revisá el micrófono o elegí Escribir consulta.",
    }
    throw new Error(
      messages[response.status] ??
        "El servicio de transcripción no está disponible. El audio sigue en esta pestaña; podés reintentar.",
    )
  }
  if (typeof data?.transcription !== "string" || !data.transcription.trim())
    throw new Error(
      "No se reconoció texto en el audio. El audio sigue en esta pestaña; podés reintentar o escribir la consulta.",
    )
  return data.transcription
}
