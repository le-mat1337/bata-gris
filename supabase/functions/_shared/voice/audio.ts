export const SAMPLE_RATE = 16000
export const SEGMENT_SECONDS = 15
export const MAX_SECONDS = 3600
export const BUCKET = "consultation-audio"
/** Independent PCM WAV files: MediaRecorder timeslices are not independent files. */
export function wav(samples: Int16Array): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2), view = new DataView(buffer)
  const ascii = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)) }
  ascii(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); ascii(8, "WAVEfmt ")
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); ascii(36, "data"); view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true)
  return buffer
}
export function validWav(buffer: ArrayBuffer, samples: number): boolean {
  if (buffer.byteLength !== 44 + samples * 2) return false
  const v = new DataView(buffer), str = (n: number, l: number) => String.fromCharCode(...new Uint8Array(buffer, n, l))
  return str(0, 4) === "RIFF" && str(8, 8) === "WAVEfmt " && str(36, 4) === "data" && v.getUint32(4, true) === buffer.byteLength - 8 && v.getUint32(16, true) === 16 && v.getUint16(20, true) === 1 && v.getUint16(22, true) === 1 && v.getUint32(24, true) === SAMPLE_RATE && v.getUint32(28, true) === SAMPLE_RATE * 2 && v.getUint16(32, true) === 2 && v.getUint16(34, true) === 16 && v.getUint32(40, true) === samples * 2
}
