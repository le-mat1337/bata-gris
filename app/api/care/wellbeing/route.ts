import { z } from "zod"
import { careFailure, CareError } from "@/lib/care/server"
import { wellbeingClient, wellbeingResult, parseWellbeingCommand, privateJson } from "@/lib/care/wellbeing-server"
import { wellbeingContextSchema, wellbeingDetailSchema, wellbeingListSchema, wellbeingReceiptSchema } from "@/lib/care/wellbeing"
import { validDate } from "@/lib/care/instructions"
const id = z.string().uuid()
export async function GET(request: Request) {
  try {
    const q = new URL(request.url).searchParams
    if ([...q.keys()].some(k => !["view", "to", "before", "id", "operation", "beforeVersion"].includes(k) || q.getAll(k).length !== 1)) throw new CareError(400, "careWellbeing.errors.checkQuery")
    const view = q.get("view") ?? "context"
    const fields: Record<string, string[]> = { context: ["view"], checkin: ["view", "to"], note: ["view", "before"], detail: ["view", "id", "beforeVersion"], receipt: ["view", "operation"] }
    if (!fields[view] || [...q.keys()].some(k => !fields[view].includes(k))) throw new CareError(400, "careWellbeing.errors.checkQuery")
    for (const k of ["id", "operation", "before"]) if (q.has(k) && !id.safeParse(q.get(k)).success) throw new CareError(400, "careWellbeing.errors.checkQuery")
    if (q.has("to") && !validDate(q.get("to")!) || q.has("beforeVersion") && !/^[1-9]\d{0,8}$/.test(q.get("beforeVersion")!)) throw new CareError(400, "careWellbeing.errors.checkQuery")
    const client = await wellbeingClient()
    let result
    if (view === "context") result = await client.rpc("care_wellbeing_context")
    else if (view === "receipt" && q.has("operation")) result = await client.rpc("care_wellbeing_receipt", { p_operation: q.get("operation") })
    else if (view === "detail" && q.has("id")) result = await client.rpc("care_wellbeing_detail", { p_id: q.get("id"), p_before: q.has("beforeVersion") ? Number(q.get("beforeVersion")) : null })
    else if (view === "checkin" || view === "note") result = await client.rpc("care_wellbeing_list", { p_kind: view, p_to: q.get("to"), p_before: q.get("before") })
    else throw new CareError(400, "careWellbeing.errors.checkQuery")
    const data = wellbeingResult(result.data, result.error)
    const schema = view === "context" ? wellbeingContextSchema : view === "detail" ? wellbeingDetailSchema : view === "receipt" ? wellbeingReceiptSchema : wellbeingListSchema
    return privateJson(schema.parse(data))
  } catch (e) { return careFailure(e) }
}
export async function POST(request: Request) {
  try {
    const command = await parseWellbeingCommand(request), client = await wellbeingClient()
    const { data, error } = await client.rpc("care_wellbeing_command", { p_command: command })
    return privateJson(wellbeingReceiptSchema.parse(wellbeingResult(data, error)))
  } catch (e) { return careFailure(e) }
}
