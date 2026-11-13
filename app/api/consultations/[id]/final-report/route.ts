import { NextResponse } from "next/server"
import { clinicalSession } from "@/lib/clinical/server"
import { apiError } from "@/lib/care/server"
import { documentSchema, type Snapshot } from "@/lib/voice/contracts"
import { renderVoicePdf } from "@/lib/reports/voice-pdf"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
type SnapshotWithLanguage = Snapshot & { language?: string | null }
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
 const { id } = await params, auth = await clinicalSession(id)
 if (auth.response) return auth.response
 const { data, error } = await auth.client.rpc("confirmed_document", { p_id: id })
 if (error) return apiError(503, "consultations.errors.documentLoad")
 if (!data) return apiError(404, "consultations.errors.notFound")
 if (!documentSchema.safeParse(data.document).success) return apiError(409, "consultations.errors.notConfirmed")
 const snapshot = data as SnapshotWithLanguage
 // Rótulos en el idioma de la consulta (ADR-042). El snapshot todavía no lo trae: se lee la sesión (RLS: solo
 // quien la registró); la consulta de otro profesional queda en español, como todas las anteriores a ADR-042.
 let language = snapshot.language
 if (!language) {
  const session = await auth.client.from("voice_sessions").select("language").eq("consultation_id", id).maybeSingle()
  language = session.data?.language ?? "es"
 }
 const pdf = await renderVoicePdf(snapshot, language)
 return new NextResponse(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="batagris-${id}.pdf"`, "Cache-Control": "private, no-store" } })
}
