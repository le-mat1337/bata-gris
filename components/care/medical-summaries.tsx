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
    <section className="medical-care-summary space-y-4 rounded-xl border bg-white p-4">
      <p>
        Resúmenes preparados por pacientes/cuidadores, con las fuentes identificadas en cada versión. Su lectura no modifica
        consultas ni la convierte en documento clínico confirmado.
      </p>
      {!verified && (
        <div>
          <p role="status">{message || "Comprobando acceso…"}</p>
          <button
            className="min-h-11 rounded-md border px-4"
            onClick={() => {
              setSelected(null)
              setRetry((n) => n + 1)
            }}
          >
            Volver a verificar
          </button>
        </div>
      )}
      <div hidden={!verified} inert={!verified}>
        {publications.map((p) => (
          <article key={p.id} className="my-3 rounded-lg border p-3">
            <p>
              Del {careDate(p.from)} al {careDate(p.to)}, inclusive
            </p>
            <p>
              Versión {p.version} · Compartió {p.name} el {careDateTime(p.at)}
            </p>
            <p>
              {p.state === "active"
                ? "Disponible"
                : p.state === "replaced"
                  ? "Sustituida por otra publicación"
                  : "Publicación retirada"}{" "}
              · Destinatario: {p.recipient}
            </p>
            {p.affected && (
              <p>
                Hay cambios posteriores en las fuentes incorporadas. La versión
                publicada conserva su contenido.
              </p>
            )}
            {p.state !== "withdrawn" && (
              <button
                className="min-h-11 rounded-md border px-4"
                onClick={() => setSelected(p.id)}
              >
                Abrir versión {p.version}
              </button>
            )}
          </article>
        ))}
        {!publications.length && (
          <p>
            Todavía no hay publicaciones dirigidas a tu cuenta para esta ficha.
          </p>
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
