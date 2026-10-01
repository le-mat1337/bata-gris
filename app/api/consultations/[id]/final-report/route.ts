import { NextResponse } from "next/server"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { documentSchema, type Snapshot } from "@/lib/voice/contracts"
import { renderVoicePdf } from "@/lib/reports/voice-pdf"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
 const { id } = await params, auth = await clinicalSession(id)
 if (auth.response) return auth.response
 const { data, error } = await auth.client.rpc("confirmed_document", { p_id: id })
 if (error) return privateClinical({ error: "No se pudo cargar el documento" }, 503)
 if (!data) return privateClinical({ error: "No encontrada" }, 404)
 if (!documentSchema.safeParse(data.document).success) return privateClinical({ error: "La consulta todavía no fue confirmada" }, 409)
 const pdf = await renderVoicePdf(data as Snapshot)
 return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="batagris-${id}.pdf"`, "Cache-Control": "private, no-store" } })
}
