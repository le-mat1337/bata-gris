import { clinicalSession } from "@/lib/clinical/server"
import { uuid } from "@/lib/care/instruction-server"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
import { queryKeys, summaryExport } from "@/lib/care/summary-server"
import { summaryRecordSchema, summaryListSchema } from "@/lib/care/summaries"
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params,
      auth = await clinicalSession(uuid(id))
    if (auth.response) {
      auth.response.headers.set("Cache-Control", "private, no-store")
      return auth.response
    }
    const q = new URL(request.url).searchParams
    queryKeys(q, ["publication", "format"])
    const publication = q.has("publication")
      ? uuid(q.get("publication")!)
      : null
    const read = async () => {
      // Ordinary RLS check of the actual patient in addition to the scoped DB RPC.
      const patient = await auth.client
        .from("patients")
        .select("id")
        .eq("id", id)
        .maybeSingle()
      if (patient.error)
        throw new CareError(503, "careSummaries.errors.recordUnverified")
      if (!patient.data) throw new CareError(404, "common.errors.accessUnavailable")
      const { data, error } = await auth.client.rpc(
        "care_summary_medical_read",
        { p_patient: id, p_publication: publication },
      )
      if (error) throw new CareError(503, "careSummaries.errors.summaryUnverified")
      if (!data) throw new CareError(404, "common.errors.accessUnavailable")
      return publication
        ? summaryRecordSchema.parse(data)
        : summaryListSchema.pick({ publications: true }).parse(data)
    }
    if (q.has("format")) {
      if (!publication) throw new CareError(400, "careSummaries.errors.choosePublication")
      return await summaryExport(q.get("format")!, read)
    }
    return privateJson(await read())
  } catch (e) {
    return careFailure(e)
  }
}
