"use client"
import { careDate, careDateTime } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import {
  summaryListSchema,
  summaryRecordSchema,
  type SummaryList,
  type SummaryRecord,
} from "@/lib/care/summaries"
import { FileText, Info, Link2Off, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusTag } from "@/components/ui/status-tag"
import { CareSummaryViewer } from "./summary-viewer"
export function MedicalCareSummaries({ patientId }: { patientId: string }) {
  const [publications, setPublications] = useState<SummaryList["publications"]>(
      [],
    ),
    [record, setRecord] = useState<SummaryRecord | null>(null),
    [selected, setSelected] = useState<string | null>(null)
  const [verified, setVerified] = useState(false),
    [message, setMessage] = useState("Comprobando acceso…"),
    [retry, setRetry] = useState(0)
  const generation = useRef(0),
    base = `/api/patients/${patientId}/care-summaries`
  const denied = useCallback(() => {
    setVerified(false)
    setRecord(null)
    setRetry((n) => n + 1)
  }, [])
  useEffect(() => {
    let alive = true,
      controller: AbortController | undefined,
      account: string | undefined
    const hide = () => {
      generation.current++
      controller?.abort()
      setVerified(false)
    }
    async function verify(background = false) {
      if (document.visibilityState === "hidden") return
      const token = ++generation.current
      controller?.abort()
      controller = new AbortController()
      if (!background) setVerified(false)
      const c = controller,
        timeout = setTimeout(() => c.abort(), 8000)
      try {
        const read = async (url: string) => {
          const r = await fetch(url, { cache: "no-store", signal: c.signal })
          if (!r.ok)
            throw Error(
              "No hay acceso vigente a resúmenes compartidos para esta ficha, o no pudo comprobarse.",
            )
          return r.json()
        }
        const items = summaryListSchema
          .pick({ publications: true })
          .parse(await read(base))
        const doc = selected
          ? summaryRecordSchema.parse(
              await read(`${base}?publication=${selected}`),
            )
          : null
        if (alive && token === generation.current) {
          setPublications(items.publications)
          setRecord(doc)
          setVerified(true)
          setMessage("")
        }
      } catch {
        if (alive && token === generation.current) {
          setVerified(false)
          setRecord(null)
          setPublications([])
          setMessage(
            "No hay acceso vigente a este contenido o no pudo comprobarse. Volvé a verificar.",
          )
        }
      } finally {
        clearTimeout(timeout)
      }
    }
    const foreground = () => void verify(),
      visibility = () =>
        document.visibilityState === "hidden" ? hide() : foreground()
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (account && account !== session?.user.id)) {
        hide()
        setRecord(null)
        setPublications([])
        setSelected(null)
      }
      account = session?.user.id
    })
    void verify()
    const timer = setInterval(() => void verify(true), 15000)
    window.addEventListener("focus", foreground)
    window.addEventListener("pageshow", foreground)
    window.addEventListener("online", foreground)
    window.addEventListener("pagehide", hide)
    window.addEventListener("offline", hide)
    document.addEventListener("visibilitychange", visibility)
    return () => {
      alive = false
      controller?.abort()
      clearInterval(timer)
      subscription.unsubscribe()
      window.removeEventListener("focus", foreground)
      window.removeEventListener("pageshow", foreground)
      window.removeEventListener("online", foreground)
      window.removeEventListener("pagehide", hide)
      window.removeEventListener("offline", hide)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [base, selected, retry])
  return (
    <section className="medical-care-summary space-y-4">
      <p className="flex items-start gap-2 rounded-control border border-brand-border bg-brand-soft p-4 text-body-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden="true" />
        <span>
          Los prepara el paciente o su familia, con las fuentes identificadas en cada versión. Leerlos no modifica
          consultas ni los convierte en documento clínico confirmado.
        </span>
      </p>
      {!verified && (
        <div className="space-y-3 rounded-card border border-line bg-surface p-6">
          {message && message !== "Comprobando acceso…" ? (
            <>
              <span className="grid size-12 place-items-center rounded-full bg-surface-muted text-ink-muted" aria-hidden="true">
                <Link2Off className="size-5" />
              </span>
              <h2 className="text-section">No hay resúmenes disponibles para tu cuenta</h2>
              <p role="status" className="text-body text-ink-muted">
                Puede que nadie te los haya compartido todavía o que no hayamos podido comprobar el acceso.
              </p>
            </>
          ) : (
            <div className="space-y-3">
              <p role="status" className="text-body-sm text-ink-muted">Comprobando acceso…</p>
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          )}
          <Button
            variant="outline"
            onClick={() => {
              setSelected(null)
              setRetry((n) => n + 1)
            }}
          >
            <RefreshCw aria-hidden="true" />
            Volver a comprobar
          </Button>
        </div>
      )}
      <div hidden={!verified} inert={!verified} className="space-y-3">
        <ul className="space-y-3">
          {publications.map((p) => (
            <li key={p.id} className="space-y-3 rounded-card border border-line bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <p className="text-body font-semibold">
                    Del {careDate(p.from)} al {careDate(p.to)}, inclusive
                  </p>
                  <p className="text-body-sm tabular-nums text-ink-muted">
                    Versión {p.version} · Compartió {p.name} el {careDateTime(p.at)}
                  </p>
                </div>
                <StatusTag tone={p.state === "active" ? "success" : "neutral"}>
                  {p.state === "active"
                    ? "Disponible"
                    : p.state === "replaced"
                      ? "Sustituida por otra versión"
                      : "Retirada"}
                </StatusTag>
              </div>
              <p className="text-body-sm text-ink-muted">Destinatario: {p.recipient}</p>
              {p.affected && (
                <p className="text-body-sm">
                  Hay cambios posteriores en las fuentes incorporadas. La versión publicada conserva su contenido.
                </p>
              )}
              {p.state !== "withdrawn" && (
                <Button variant="secondary" tone="brand" onClick={() => setSelected(p.id)}>
                  <FileText aria-hidden="true" />
                  Abrir versión {p.version}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!publications.length && (
          <EmptyState
            title="Todavía no hay resúmenes compartidos con tu cuenta"
            description="Cuando el paciente o su familia te compartan uno para esta ficha, aparece acá."
          />
        )}
        {record && selected && (
          <CareSummaryViewer
            record={record}
            enabled={verified}
            onDenied={denied}
            exportUrl={`${base}?publication=${selected}`}
            medical
          />
        )}
      </div>
    </section>
  )
}
