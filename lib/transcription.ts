/**
 * Cliente de transcripción (Sesión 5): envía el audio a /api/transcriptions
 * y devuelve el texto. El audio no se persiste en ningún punto; la
 * transcripción se guarda recién cuando el médico la confirma.
 *
 * La heurística legacy de estructuración por keywords (`structureTranscription`)
 * fue eliminada: confundía omisión con negación ("no informa" → "niega").
 * La estructuración clínica real llega con IA + Zod en la Sesión 6.
 */
export async function transcribeAudio(audioBlob: Blob): Promise<string> {
  const formData = new FormData()
  formData.append("audio", audioBlob, "recording.webm")

  const response = await fetch("/api/transcriptions", {
    method: "POST",
    body: formData,
  })

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(data?.error ?? "No se pudo transcribir el audio")
  }
  return data.transcription as string
}
