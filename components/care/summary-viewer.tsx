"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { SummaryRecord } from "@/lib/care/summaries"
import { summarySections, summaryText } from "@/lib/care/summary-presentation"
import { CareReader, CareMessageAudio } from "./care-reader"
export function CareSummaryViewer({
  record,
  exportUrl,
  enabled = true,
  onDenied,
  medical = false,
}: {
  record: SummaryRecord
  exportUrl?: string
  enabled?: boolean
  onDenied: () => void
  medical?: boolean
}) {
  const [message, setMessage] = useState(""),
    [fallback, setFallback] = useState(false),
    [busy, setBusy] = useState(false)
  const alive = useRef(true),
    context = useRef(0),
    allowed = useRef(enabled)
  useLayoutEffect(() => {
    allowed.current = enabled
  }, [enabled])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    context.current++
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Remove export UI when the authorized context changes.
    setFallback(false)
    setMessage("")
  }, [record.id, enabled])
  async function exportFile(format: "text" | "pdf") {
    if (!exportUrl || !enabled || busy) return
    const current = context.current
    setBusy(true)
    setMessage("")
    setFallback(false)
    try {
      const response = await fetch(`${exportUrl}&format=${format}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      })
      if (!alive.current || !allowed.current || current !== context.current)
        return
      if (!response.ok) {
        if ([401, 403, 404].includes(response.status)) onDenied()
        throw Error("No pudimos exportar. Volvé a comprobar el acceso.")
      }
      if (format === "text") {
        const text = await response.text()
        if (!alive.current || !allowed.current || current !== context.current)
          return
        try {
          await navigator.clipboard.writeText(text)
          setMessage("Resumen copiado.")
        } catch {
          setFallback(true)
          setMessage(
            "No se pudo copiar. Seleccioná el texto y copialo manualmente.",
          )
        }
      } else {
        const blob = await response.blob()
        if (!alive.current || !allowed.current || current !== context.current)
          return
        const url = URL.createObjectURL(blob),
          a = document.createElement("a")
        a.href = url
        a.download = `resumen-cuidado-v${record.version}.pdf`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        setMessage("PDF preparado para descargar.")
      }
    } catch {
      if (alive.current && current === context.current)
        setMessage("No pudimos exportar. Comprobá el acceso y reintentá.")
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  return (
    <div className="care-summary-document">
      <CareReader label="Escuchar resumen por secciones" sections={summarySections(record)} enabled={enabled}/>
      {record.hasChanges && (
        <p className="care-alert" role="status">
          {medical
            ? "Hay cambios posteriores en las fuentes incorporadas. Esta publicación conserva el corte mostrado."
            : "Hay cambios posteriores en el círculo. Esta versión conserva el corte mostrado; podés preparar otra versión."}
        </p>
      )}
      {summarySections(record).map((s, i) => (
        <details key={s.title} open={i < 2} className="care-summary-section">
          <summary>{s.title}</summary>
          <div>
            {s.lines.map((line, j) => (
              <p key={j}>{line}</p>
            ))}
          </div>
        </details>
      ))}
      {exportUrl && (
        <div className="care-actions">
          <button
            className="care-btn care-btn-outline"
            disabled={!enabled || busy}
            onClick={() => void exportFile("text")}
          >
            Copiar resumen
          </button>
          <button
            className="care-btn"
            disabled={!enabled || busy}
            onClick={() => void exportFile("pdf")}
          >
            Descargar PDF
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      <CareMessageAudio text={message}/>
      {fallback && (
        <textarea
          aria-label="Resumen para copiar manualmente"
          readOnly
          value={summaryText(record)}
          onFocus={(e) => e.currentTarget.select()}
          rows={12}
        />
      )}
    </div>
  )
}
