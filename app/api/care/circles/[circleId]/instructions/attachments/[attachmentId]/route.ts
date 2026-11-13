import { careFailure, CareError, privateJson } from "@/lib/care/server"
import {
  CARE_FILE_BUCKET,
  cleanupAttachments,
  instructionClient,
  instructionResult,
  limitedBody,
  sameOrigin,
  uuid,
} from "@/lib/care/instruction-server"
import { attachmentReservationSchema, MAX_ATTACHMENT_BYTES } from "@/lib/care/instructions"
import { AttachmentInvalid, validateAttachment } from "@/lib/care/attachment-validation"
export const runtime = "nodejs"
type Context = { params: Promise<{ circleId: string; attachmentId: string }> }
export async function POST(request: Request, { params }: Context) {
  try {
    sameOrigin(request)
    const { circleId, attachmentId } = await params
    const client = await instructionClient(circleId)
    uuid(attachmentId)
    const bytes = await limitedBody(request, MAX_ATTACHMENT_BYTES + 16384)
    let form: FormData
    try {
      form = await new Request(request.url, {
        method: "POST",
        headers: request.headers,
        body: bytes,
      }).formData()
    } catch {
      throw new CareError(400, "careInstructions.errors.reviewFile")
    }
    if (Array.from(form.keys()).sort().join(",") !== "file,instructionId")
      throw new CareError(400, "careInstructions.errors.reviewFile")
    const file = form.get("file")
    if (!(file instanceof File)) throw new CareError(400, "careInstructions.errors.chooseFile")
    const extensions: Record<string, RegExp> = {
      "image/png": /\.png$/i,
      "image/jpeg": /\.jpe?g$/i,
      "application/pdf": /\.pdf$/i,
    }
    if (!extensions[file.type]?.test(file.name))
      throw new CareError(415, "careInstructions.errors.fileExtension")
    if (file.size > MAX_ATTACHMENT_BYTES) throw new CareError(413, "careInstructions.errors.attachmentTooLarge")
    const payload = new Uint8Array(await file.arrayBuffer())
    const sha256 = await validateAttachment(payload, file.type)
    const name = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 180) || "respaldo"
    const parsed = attachmentReservationSchema.safeParse({
      instructionId: form.get("instructionId"),
      id: attachmentId,
      name,
      mime: file.type,
      size: file.size,
      sha256,
    })
    if (!parsed.success) throw new CareError(400, "careInstructions.errors.reviewAttachment")
    await cleanupAttachments(client, circleId)
    const { data, error } = await client.rpc("care_attachment_reserve", {
      p_circle: circleId,
      p_file: parsed.data,
    })
    if (error || !data || data.status !== 200) return await instructionResult(data, error)
    const stored = await client.storage.from(CARE_FILE_BUCKET).upload(data.path, payload, {
      contentType: file.type,
      upsert: false,
      cacheControl: "0",
    })
    // A lost upload response or a retry after commit may find the immutable object already there.
    if (stored.error) {
      const existing = await client.storage.from(CARE_FILE_BUCKET).download(data.path)
      if (
        existing.error ||
        !existing.data ||
        (await validateAttachment(new Uint8Array(await existing.data.arrayBuffer()), file.type)) !==
          sha256
      )
        throw new CareError(503, "careInstructions.errors.uploadUnverified")
    }
    return privateJson({ id: attachmentId })
  } catch (e) {
    return careFailure(e instanceof AttachmentInvalid ? new CareError(415, e.message) : e)
  }
}
export async function GET(_request: Request, { params }: Context) {
  try {
    const { circleId, attachmentId } = await params
    const client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_attachment_read", {
      p_circle: circleId,
      p_id: uuid(attachmentId),
    })
    if (error) throw new CareError(503, "careInstructions.errors.attachmentUnverified")
    if (!data) throw new CareError(404, "common.errors.accessUnavailable")
    const result = await client.storage.from(CARE_FILE_BUCKET).download(data.path)
    if (result.error || !result.data) {
      const access = await client.rpc("care_attachment_read", {
        p_circle: circleId,
        p_id: attachmentId,
      })
      if (!access.error && !access.data) throw new CareError(404, "common.errors.accessUnavailable")
      throw new CareError(503, "careInstructions.errors.downloadFailed")
    }
    const bytes = new Uint8Array(await result.data.arrayBuffer())
    if (bytes.length !== data.size || (await validateAttachment(bytes, data.mime)) !== data.sha256)
      throw new CareError(415, "careInstructions.errors.attachmentNotAvailable")
    // Final authorization after downloading/validation, before returning any bytes.
    const check = await client.rpc("care_attachment_read", {
      p_circle: circleId,
      p_id: attachmentId,
    })
    if (check.error) throw new CareError(503, "careInstructions.errors.accessUnverifiedShort")
    if (!check.data) throw new CareError(404, "common.errors.accessUnavailable")
    return new Response(bytes, {
      headers: {
        "Content-Type": data.mime,
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="respaldo"; filename*=UTF-8''${encodeURIComponent(data.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "Referrer-Policy": "no-referrer",
      },
    })
  } catch (e) {
    return careFailure(
      e instanceof AttachmentInvalid ? new CareError(415, "careInstructions.errors.attachmentNotAvailable") : e,
    )
  }
}
