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

/** Código del problema de micrófono; la pantalla lo muestra con consultations.audio.<código> (ADR-042). */
export type MicrophoneErrorCode = "denied" | "notFound" | "unsupported" | "unavailable"
export function microphoneError(error: unknown): MicrophoneErrorCode {
  const name = error instanceof Error ? error.name : ""
  if (["NotAllowedError", "SecurityError"].includes(name)) return "denied"
  if (["NotFoundError", "OverconstrainedError"].includes(name)) return "notFound"
  if (name === "NotSupportedError") return "unsupported"
  return "unavailable"
}
