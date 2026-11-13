// Browser-only: phone cameras produce JPEGs above the 3 MiB server limit. Re-encoding also
// applies EXIF orientation and drops metadata (including GPS) before anything leaves the device.
import { MAX_ATTACHMENT_BYTES } from "./instructions"

export const PHOTO_MAX_SIDE = 2560
export const PHOTO_MAX_PIXELS = 24_000_000
export const PHOTO_TARGET_BYTES = Math.floor(MAX_ATTACHMENT_BYTES * 0.93)
// La pantalla muestra el texto por código (careInstructions.photo.<code>). El mensaje es técnico y sin
// imports, porque scripts/check-care-photo-prepare.mjs carga este archivo solo en el navegador.
export type PhotoProblem = "type" | "size"
const technical: Record<PhotoProblem, string> = {
  type: "photo type: JPEG or PNG only; HEIC/HEIF must be exported or converted", // i18n-ignore: mensaje técnico
  size: "photo size: could not get under 3 MB", // i18n-ignore: mensaje técnico
}

export class PhotoPrepareError extends Error {
  constructor(public code: PhotoProblem) {
    super(technical[code])
    this.name = "PhotoPrepareError"
  }
}

const QUALITIES = [0.9, 0.85, 0.8, 0.72, 0.64]

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))
}

export async function preparePhoto(file: File): Promise<File> {
  if (!["image/jpeg", "image/png"].includes(file.type)) throw new PhotoPrepareError("type")
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  } catch {
    throw new PhotoPrepareError("type")
  }
  try {
    const { width, height } = bitmap
    // A small PNG (screenshots, scanned text) stays lossless and has no camera metadata.
    if (file.type === "image/png" && file.size <= MAX_ATTACHMENT_BYTES && width * height <= PHOTO_MAX_PIXELS)
      return file
    let scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(width, height), Math.sqrt(PHOTO_MAX_PIXELS / (width * height)))
    for (let attempt = 0; attempt < 4; attempt++, scale *= 0.8) {
      const canvas = document.createElement("canvas")
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const context = canvas.getContext("2d")
      if (!context) throw new PhotoPrepareError("size")
      context.fillStyle = "#fff"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const quality of QUALITIES) {
        const blob = await encode(canvas, quality)
        if (blob && blob.size <= PHOTO_TARGET_BYTES) {
          const name = (file.name || "foto").replace(/\.[^.]*$/, "") + ".jpg"
          return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() })
        }
      }
    }
    throw new PhotoPrepareError("size")
  } finally {
    bitmap.close()
  }
}
