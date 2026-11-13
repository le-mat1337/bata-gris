"use client"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import type { SummaryRecord } from "@/lib/care/summaries"
import { summarySections, summaryText } from "@/lib/care/summary-presentation"
import { CareReader, CareMessageAudio } from "./care-reader"
export function CareSummaryViewer({
  record,
  exportUrl,
  enabled = true,
  onDenied,
  medical = false,
  look = "legacy",
}: {
  record: SummaryRecord
  exportUrl?: string
  enabled?: boolean
  onDenied: () => void
  medical?: boolean
  // «cuidado»: aspecto del portal de cuidado (rework L8); el lado médico conserva el suyo.
  look?: "legacy" | "cuidado"
}) {
  const t = useTranslations("careSummaries"),
    ti = useTranslations("careInstructions"),
    locale = useLocale()
  // Misma proyección que la copia y el PDF del servidor, con los rótulos del idioma de quien mira.
  const tr = { summaries: t, instructions: ti }
  const sections = summarySections(record, tr, locale)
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
        throw Error(t("viewer.exportDenied"))
      }
      if (format === "text") {
        const text = await response.text()
        if (!alive.current || !allowed.current || current !== context.current)
          return
        try {
          await navigator.clipboard.writeText(text)
          setMessage(t("viewer.copied"))
        } catch {
          setFallback(true)
          setMessage(t("viewer.copyFailed"))
        }
      } else {
        const blob = await response.blob()
        if (!alive.current || !allowed.current || current !== context.current)
          return
        const url = URL.createObjectURL(blob),
          a = document.createElement("a")
        a.href = url
        a.download = t("files.pdf", { version: record.version })
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
        setMessage(t("viewer.pdfReady"))
      }
    } catch {
      if (alive.current && current === context.current)
        setMessage(t("viewer.exportFailed"))
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  if (look === "cuidado")
    return (
      <div className="space-y-3">
        <CareReader label={t("viewer.listen")} sections={sections} enabled={enabled}/>
        {record.hasChanges && (
          <p className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]" role="status">
            {t("viewer.laterChanges")}
          </p>
        )}
        {sections.map((s, i) => (
          <details key={s.title} open={i < 2} className="rounded-2xl border border-care-line bg-care-surface px-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">{s.title}</summary>
            <div className="space-y-1 pb-3 text-[0.9375rem]">
              {s.lines.map((line, j) => (
                <p key={j} className="care-literal">{line}</p>
              ))}
            </div>
          </details>
        ))}
        {exportUrl && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]" disabled={!enabled || busy} onClick={() => void exportFile("text")}>
              {t("viewer.copy")}
            </button>
            <button type="button" className="cuidado-btn min-h-11 px-4 text-[0.9375rem]" disabled={!enabled || busy} onClick={() => void exportFile("pdf")}>
              {t("viewer.downloadPdf")}
            </button>
          </div>
        )}
        {message && <p role="status" className="text-[0.9375rem]">{message}</p>}
        <CareMessageAudio text={message}/>
        {fallback && (
          <textarea className="cuidado-field" aria-label={t("viewer.manualCopy")} readOnly value={summaryText(record, tr, locale)} onFocus={(e) => e.currentTarget.select()} rows={12} />
        )}
      </div>
    )
  return (
    <div className="care-summary-document">
      <CareReader label={t("viewer.listen")} sections={sections} enabled={enabled}/>
      {record.hasChanges && (
        <p className="care-alert" role="status">
          {medical ? t("viewer.laterSourceChanges") : t("viewer.laterChanges")}
        </p>
      )}
      {sections.map((s, i) => (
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
            {t("viewer.copy")}
          </button>
          <button
            className="care-btn"
            disabled={!enabled || busy}
            onClick={() => void exportFile("pdf")}
          >
            {t("viewer.downloadPdf")}
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      <CareMessageAudio text={message}/>
      {fallback && (
        <textarea
          aria-label={t("viewer.manualCopy")}
          readOnly
          value={summaryText(record, tr, locale)}
          onFocus={(e) => e.currentTarget.select()}
          rows={12}
        />
      )}
    </div>
  )
}
