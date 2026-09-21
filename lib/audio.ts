/** Contrato técnico de captura/transporte. No contiene ni persiste material clínico. */
export const MAX_AUDIO_BYTES = 4_000_000
export const MAX_MULTIPART_BYTES = 4_100_000
// El tamaño suele alcanzarse antes. No se garantiza una duración por formato.
export const MAX_CAPTURE_SECONDS = 28_800
export const RECORDING_MIMES = ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm"] as const

export function audioExtension(mime: string): string | null {
  switch (mime.split(";")[0].trim().toLowerCase()) {
    case "audio/webm":
      return "webm"
    case "audio/mp4":
      return "mp4"
    case "audio/mpeg":
      return "mp3"
    case "audio/wav":
    case "audio/x-wav":
      return "wav"
    default:
      return null
  }
}

export function microphoneError(error: unknown): string {
  const name = error instanceof Error ? error.name : ""
  if (["NotAllowedError", "SecurityError"].includes(name))
    return "No se autorizó el micrófono. Revisá el permiso del navegador o elegí Escribir consulta."
  if (["NotFoundError", "OverconstrainedError"].includes(name))
    return "No se encontró un micrófono disponible. Conectá uno o elegí Escribir consulta."
  if (name === "NotSupportedError")
    return "Este navegador no ofrece un formato de audio compatible. Probá otro navegador o elegí Escribir consulta."
  return "No se pudo usar el micrófono. Puede estar ocupado o desconectado. Revisá el dispositivo y reintentá."
}
