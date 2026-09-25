import { NextRequest, NextResponse } from "next/server"
import { renderToBuffer } from "@react-pdf/renderer"
import { PatientInstructionsDocument } from "@/lib/reports/final-report-pdf"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    auth = await clinicalSession(id)
  if (auth.response) return auth.response
  const version = Number(req.nextUrl.searchParams.get("version"))
  if (!Number.isInteger(version) || version < 1) return privateClinical({ error: "Versión inválida" }, 400)
  const { data, error } = await auth.client
    .from("clinical_closures")
    .select("version,created_at,indications,alarms,follow_up,documents")
    .eq("consultation_id", id)
    .eq("version", version)
    .maybeSingle()
  if (error) return privateClinical({ error: "Documento no disponible" }, 503)
  if (!data) return privateClinical({ error: "No encontrado" }, 404)
  const sections = [
    { key: "indicaciones", title: "Indicaciones", text: data.indications },
    { key: "alarmas", title: "Pautas de alarma", text: data.alarms },
    { key: "seguimiento", title: "Seguimiento", text: data.follow_up },
  ].filter((s) => data.documents.includes(s.key))
  const pdf = await renderToBuffer(
    PatientInstructionsDocument({ version, createdAt: data.created_at, sections }),
  )
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="indicaciones-v${version}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  })
}
