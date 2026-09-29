import { NextResponse } from "next/server"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { documentSchema, type Snapshot } from "@/lib/voice/contracts"
import { renderVoicePdf } from "@/lib/reports/voice-pdf"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
 const { id } = await params, auth = await clinicalSession(id)
 if (auth.response) return auth.response
 const { data, error } = await auth.client.from("voice_sessions").select("final").eq("consultation_id", id).maybeSingle()
 if (error) return privateClinical({ error: "No se pudo cargar el documento" }, 503)
 if (!data) return privateClinical({ error: "No encontrada" }, 404)
 if (!data.final || !documentSchema.safeParse(data.final.document).success) return privateClinical({ error: "La consulta todavía no fue confirmada" }, 409)
 const pdf = await renderVoicePdf(data.final as Snapshot)
 await auth.client.from("audit_logs").insert({ consultation_id: id, actor_id: auth.doctorId, action: "final_report_downloaded", after: { format: "pdf", workflow: "voice.v1" } })
 return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="batagris-${id}.pdf"`, "Cache-Control": "private, no-store" } })
}
