import { renderToBuffer } from "@react-pdf/renderer"
import { FinalReportDocument } from "@/lib/reports/final-report-pdf"
import type { FinalReportData } from "@/lib/reports/final-report-data"

/**
 * Render server-side del informe a un Buffer PDF (Sesión 10). Se ejecuta en el
 * route handler (runtime Node), nunca en el cliente ni en Edge. El PDF se
 * genera on-demand y NO se persiste en disco ni en Supabase.
 */
export async function renderFinalReportPdf(data: FinalReportData): Promise<Buffer> {
  return renderToBuffer(<FinalReportDocument data={data} />)
}
