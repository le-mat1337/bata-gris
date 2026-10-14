import sharp from "sharp"
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFStream } from "pdf-lib"
import { createHash } from "node:crypto"
import { MAX_ATTACHMENT_BYTES, attachmentTypes } from "./instructions"

export class AttachmentInvalid extends Error {}
// Decode/parse, not merely trust extension, browser MIME or a leading signature.
export async function validateAttachment(bytes: Uint8Array, mime: string) {
  if (
    !bytes.length ||
    bytes.length > MAX_ATTACHMENT_BYTES ||
    !attachmentTypes.includes(mime as (typeof attachmentTypes)[number])
  )
    throw new AttachmentInvalid("Usá una foto JPEG/PNG o PDF de hasta 3 MB.")
  const buffer = Buffer.from(bytes)
  try {
    if (mime === "application/pdf") {
      if (
        !buffer
          .subarray(0, 8)
          .toString("ascii")
          .match(/^%PDF-[12]\.\d/) ||
        !/%%EOF\s*$/.test(buffer.subarray(-1024).toString("latin1"))
      )
        throw Error()
      const pdf = await PDFDocument.load(bytes, {
        throwOnInvalidObject: true,
        updateMetadata: false,
      })
      if (pdf.isEncrypted || pdf.getPageCount() < 1 || pdf.getPageCount() > 100) throw Error()
      const forbidden = new Set([
        "JavaScript",
        "JS",
        "Launch",
        "EmbeddedFiles",
        "EmbeddedFile",
        "RichMedia",
        "XFA",
        "AA",
        "OpenAction",
        "SubmitForm",
        "ImportData",
      ])
      const visited = new Set<unknown>()
      function inspect(value: unknown) {
        if (visited.has(value)) return
        visited.add(value)
        if (visited.size > 50000) throw Error()
        if (value instanceof PDFName && forbidden.has(value.decodeText())) throw Error()
        if (value instanceof PDFStream) inspect(value.dict)
        if (value instanceof PDFDict)
          for (const [key, child] of value.entries()) {
            if (forbidden.has(key.decodeText())) throw Error()
            inspect(child)
          }
        if (value instanceof PDFArray) for (const child of value.asArray()) inspect(child)
      }
      for (const [, value] of pdf.context.enumerateIndirectObjects()) inspect(value)
    } else {
      const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      const jpg = buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
      if (mime === "image/png" ? !png : !jpg) throw Error()
      const decoder = sharp(buffer, {
        failOn: "warning",
        limitInputPixels: 24_000_000,
        animated: false,
      })
      const meta = await decoder.metadata()
      if (meta.format !== (mime === "image/png" ? "png" : "jpeg") || (meta.pages ?? 1) !== 1)
        throw Error()
      await decoder.raw().toBuffer()
    }
  } catch {
    throw new AttachmentInvalid(
      "El archivo no es una foto JPEG/PNG o PDF válido. Usá una imagen de hasta 24 megapíxeles o PDF de hasta 100 páginas, sin contraseña ni contenido activo.",
    )
  }
  return createHash("sha256").update(bytes).digest("hex")
}
