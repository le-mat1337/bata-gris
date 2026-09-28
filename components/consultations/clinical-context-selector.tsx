"use client"
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import type { HistorySource, ContextSnapshot } from "@/lib/clinical/contracts"
import { FileText, X } from "lucide-react"
import { useWorkProtection } from "./work-protection"

type Choice = { source: HistorySource; redactions: string }
type Selection = Record<string, Choice>
export type ContextPreparation = { prepare: (summary: string, version: string | null) => Promise<string> }
const omitted = (choice: Choice) =>
  choice.redactions
    .split("\n")
    .filter(Boolean)
    .reduce((text, part) => text.split(part).join("[dato omitido]"), choice.source.text)
const date = (value: string) =>
  new Date(value).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Tucuman" })
const title = (source: HistorySource) =>
  source.text
    .split("\n")
    .find((line) => line.trim())
    ?.slice(0, 100) || "Consulta anterior"

export const ClinicalContextSelector = forwardRef<
  ContextPreparation,
  {
    id: string
    summary: string
    patientName?: string
    disabled?: boolean
    onCount?: (count: number) => void
  }
>(function ClinicalContextSelector(
  { id, summary, patientName = "Paciente de esta consulta", disabled, onCount },
  ref,
) {
  const [items, setItems] = useState<HistorySource[]>([])
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [selected, setSelected] = useState<Selection>({})
  const [draft, setDraft] = useState<Selection>({})
  const [prepared, setPrepared] = useState(summary)
  const [draftPrepared, setDraftPrepared] = useState(summary)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [period, setPeriod] = useState("")
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState("")
  const [dirty, setDirty] = useState(false)
  const [remoteCandidate, setRemoteCandidate] = useState<ContextSnapshot | null>(null)
  const snapshot = useRef<ContextSnapshot | null>(null)
  const request = useRef<{
    operationId: string
    expectedContextId: string | null
    expectedSummaryAt: string | null
    preparedSummary: string
    references: { consultationId: string; signedAt: string; redactions: string[] }[]
  } | null>(null)
  const lock = useRef(false)
  const opener = useRef<HTMLButtonElement>(null)
  const previousSummary = useRef(summary)
  const latestSummary = useRef(summary)
  useWorkProtection(
    dirty ||
      busy ||
      (open && (JSON.stringify(draft) !== JSON.stringify(selected) || draftPrepared !== prepared)),
  )
  useEffect(() => {
    latestSummary.current = summary
  }, [summary])
  useEffect(() => {
    if (previousSummary.current !== summary) {
      previousSummary.current = summary
      setPrepared(summary)
      setDraftPrepared(summary)
      request.current = null
    }
  }, [summary])
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/consultations/${id}/context`, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error("No se pudieron cargar los antecedentes.")
        return r.json()
      })
      .then((d) => {
        if (controller.signal.aborted) return
        snapshot.current = d.context ?? null
        setItems(d.items)
        setHasMore(d.items.length === 20)
        setLoaded(true)
        if (d.context) {
          const saved = d.context as ContextSnapshot
          const restored = Object.fromEntries(
            saved.sources.map((source) => [
              source.consultationId,
              { source, redactions: source.redactions.join("\n") },
            ]),
          )
          setSelected(restored)
          onCount?.(saved.sources.length)
          if (saved.original_summary === latestSummary.current) setPrepared(saved.prepared_summary)
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [id, onCount])
  async function more() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError("")
    try {
      const p = loaded ? page + 1 : 0
      const r = await fetch(`/api/consultations/${id}/context?page=${p}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      })
      const d = await r.json()
      if (!r.ok) throw Error("No se pudo cargar el historial. Conservamos la selección.")
      setItems((old) => [...new Map([...old, ...d.items].map((x) => [x.consultationId, x])).values()])
      setPage(p)
      setHasMore(d.items.length === 20)
      setLoaded(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar")
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  useImperativeHandle(ref, () => ({
    prepare: async (confirmed, version) => {
      if (!loaded || lock.current) throw Error("Esperá a que carguen los antecedentes o reintentá su carga.")
      lock.current = true
      setBusy(true)
      try {
        const preparedSummary = summary.trim() === confirmed ? prepared : confirmed
        if (!request.current) {
          const fresh = await fetch(`/api/consultations/${id}/context`, { cache: "no-store" })
          if (!fresh.ok) throw Error("No se pudo comprobar la preparación anterior.")
          const latest = await fresh.json()
          if (latest.context?.id !== snapshot.current?.id && latest.context) {
            setRemoteCandidate(latest.context)
            throw Error(
              "Los antecedentes cambiaron en otra pestaña. Revisá la selección guardada antes de continuar.",
            )
          }
          snapshot.current = latest.context ?? null
          if (
            snapshot.current?.original_summary === confirmed &&
            snapshot.current.prepared_summary === preparedSummary &&
            JSON.stringify(
              snapshot.current.sources.map((x) => ({ id: x.consultationId, redactions: x.redactions })),
            ) ===
              JSON.stringify(
                Object.values(selected).map((x) => ({
                  id: x.source.consultationId,
                  redactions: x.redactions.split("\n").filter(Boolean),
                })),
              )
          ) {
            setDirty(false)
            return snapshot.current.id
          }
        }
        request.current ??= {
          operationId: crypto.randomUUID(),
          expectedContextId: snapshot.current?.id ?? null,
          expectedSummaryAt: version,
          preparedSummary,
          references: Object.values(selected).map(({ source, redactions }) => ({
            consultationId: source.consultationId,
            signedAt: source.signedAt,
            redactions: redactions.split("\n").filter(Boolean),
          })),
        }
        const requestBody = request.current
        // Same operation ID is retained after an uncertain response; the RPC is idempotent.
        const r = await fetch(`/api/consultations/${id}/context`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          signal: AbortSignal.timeout(20000),
        })
        const d = await r.json()
        if (!r.ok) {
          if (r.status === 409) {
            request.current = null
            throw Error(
              "El resumen o sus antecedentes cambiaron. Revisá la selección antes de preparar de nuevo.",
            )
          }
          throw Error(d.error || "No se pudo preparar el contexto. Tu resumen está guardado.")
        }
        const check = await fetch(`/api/consultations/${id}/context`, { cache: "no-store" })
        if (!check.ok) throw Error("No se pudo comprobar el contexto guardado. Reintentá la comprobación.")
        const current = await check.json()
        if (current.context?.id !== d.context?.id || current.context?.original_summary !== confirmed)
          throw Error("La preparación cambió. Revisá los antecedentes antes de continuar.")
        snapshot.current = current.context
        request.current = null
        setDirty(false)
        return current.context.id
      } finally {
        lock.current = false
        setBusy(false)
      }
    },
  }))
  const visible = items.filter(
    (x) =>
      (!query || x.text.toLocaleLowerCase().includes(query.toLocaleLowerCase())) &&
      (!period || x.date.slice(0, 10) >= period),
  )
  function close() {
    if (JSON.stringify(draft) !== JSON.stringify(selected) || draftPrepared !== prepared) {
      if (!window.confirm("¿Descartar los cambios de esta selección de antecedentes?")) return
    }
    setOpen(false)
  }
  return (
    <section className="rounded-lg bg-blue-50 p-4">
      {remoteCandidate && (
        <div className="mb-4 space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <h3 className="font-semibold">La selección guardada cambió</h3>
          <details>
            <summary>Comparar preparación guardada</summary>
            <p className="whitespace-pre-wrap break-words">{remoteCandidate.prepared_summary}</p>
            {remoteCandidate.sources.map((source) => (
              <p key={source.consultationId} className="mt-3 whitespace-pre-wrap break-words">
                {date(source.date)} · {source.preparedText}
              </p>
            ))}
          </details>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                const restored = Object.fromEntries(
                  remoteCandidate.sources.map((source) => [
                    source.consultationId,
                    { source, redactions: source.redactions.join("\n") },
                  ]),
                )
                setSelected(restored)
                setPrepared(
                  remoteCandidate.original_summary === summary ? remoteCandidate.prepared_summary : summary,
                )
                onCount?.(remoteCandidate.sources.length)
                snapshot.current = remoteCandidate
                request.current = null
                setRemoteCandidate(null)
                setDirty(true)
              }}
            >
              Usar selección guardada
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                snapshot.current = remoteCandidate
                request.current = null
                setRemoteCandidate(null)
                setDirty(true)
              }}
            >
              Comparé: conservar mi selección
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold">
            <FileText className="size-5" />
            Antecedentes incluidos en el análisis
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {Object.keys(selected).length
              ? `Consulta actual + ${Object.keys(selected).length} consultas anteriores.`
              : "Solo consulta actual."}
          </p>
        </div>
        <Button
          ref={opener}
          variant="outline"
          disabled={disabled || busy}
          onClick={() => {
            setDraft(selected)
            setDraftPrepared(prepared)
            setOpen(true)
          }}
        >
          Elegir antecedentes
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {Object.values(selected).map(({ source }) => (
          <span key={source.consultationId} className="rounded-full bg-accent px-3 py-1 text-sm">
            {date(source.date)} · {title(source)}
          </span>
        ))}
      </div>
      {error && (
        <div role="alert" className="mt-2 text-sm text-destructive">
          {error}
          <Button variant="outline" onClick={more} disabled={busy}>
            Reintentar antecedentes
          </Button>
        </div>
      )}
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) close()
        }}
      >
        <DialogContent
          className="flex max-h-[92dvh] w-[calc(100%-1rem)] max-w-6xl flex-col gap-0 overflow-hidden bg-white p-0"
          onInteractOutside={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            opener.current?.focus()
          }}
        >
          <header className="border-b p-5">
            <DialogTitle className="text-2xl">Elegir antecedentes</DialogTitle>
            <DialogDescription className="mt-2">
              Seleccioná qué consultas anteriores se usarán en este análisis.
            </DialogDescription>
            <p className="mt-3 font-medium">{patientName}</p>
          </header>
          <div className="context-dialog-body">
            <section className="min-w-0 space-y-3 p-5">
              <h3 className="text-lg font-semibold">Consultas anteriores</h3>
              <div className="flex flex-wrap gap-2">
                <Input
                  aria-label="Buscar en consultas cargadas"
                  placeholder="Buscar en consultas cargadas"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <label className="text-sm">
                  Desde la fecha
                  <Input type="date" value={period} onChange={(e) => setPeriod(e.target.value)} />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                Búsqueda y período sobre las {items.length} consultas cargadas. Cargá más para ampliar el
                historial. Se conserva la selección al filtrar.
              </p>
              {!loaded && <p role="status">Cargando antecedentes…</p>}
              {loaded && !visible.length && <p>No hay consultas anteriores que coincidan.</p>}
              {visible.map((source) => (
                <article
                  key={source.consultationId}
                  className={`rounded-lg border p-4 ${draft[source.consultationId] ? "border-primary bg-accent/30" : "bg-white"}`}
                >
                  <label className="flex items-start gap-3">
                    <input
                      className="mt-1 size-5 accent-teal-700"
                      type="checkbox"
                      checked={!!draft[source.consultationId]}
                      disabled={!draft[source.consultationId] && Object.keys(draft).length >= 10}
                      onChange={(e) =>
                        setDraft((old) => {
                          const next = { ...old }
                          if (e.target.checked) next[source.consultationId] = { source, redactions: "" }
                          else delete next[source.consultationId]
                          return next
                        })
                      }
                    />
                    <span>
                      <span className="block font-semibold">
                        {date(source.date)} · {title(source)}
                      </span>
                      <span className="mt-1 inline-block rounded-full bg-muted px-2 py-1 text-xs">
                        {source.kind === "structured"
                          ? "Resultado médico validado"
                          : "Fuente histórica · Estructura no disponible"}
                      </span>
                    </span>
                  </label>
                  <details className="mt-3">
                    <summary className="text-sm text-primary">Ver contenido</summary>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm">{source.text}</p>
                  </details>
                </article>
              ))}
              {hasMore && (
                <Button variant="outline" disabled={busy} onClick={more}>
                  {busy ? "Cargando…" : "Cargar más consultas"}
                </Button>
              )}
            </section>
            <section className="min-w-0 space-y-4 bg-blue-50 p-5">
              <h3 className="text-lg font-semibold">Se incluirá en el análisis</h3>
              <p className="rounded-lg bg-white p-3 font-medium">
                Resumen de la consulta actual · Obligatorio
              </p>
              <p>{Object.keys(draft).length} consultas anteriores seleccionadas (máximo 10)</p>
              {Object.values(draft).map(({ source }) => (
                <div
                  className="flex items-center justify-between gap-2 rounded-lg bg-white p-3"
                  key={source.consultationId}
                >
                  <span>
                    {date(source.date)} · {title(source)}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Quitar antecedente del ${date(source.date)}`}
                    onClick={() =>
                      setDraft((old) => {
                        const next = { ...old }
                        delete next[source.consultationId]
                        return next
                      })
                    }
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              ))}
              <h4 className="font-semibold">Vista previa del contenido clínico</h4>
              <div className="space-y-3 rounded-lg bg-white p-3 text-sm">
                <p className="font-semibold">Consulta actual</p>
                <p className="whitespace-pre-wrap break-words">
                  {draftPrepared || "El resumen todavía está vacío."}
                </p>
                {Object.values(draft).map((choice) => (
                  <div key={choice.source.consultationId}>
                    <p className="font-semibold">
                      {date(choice.source.date)} ·{" "}
                      {choice.source.kind === "structured" ? "Resultado validado" : "Registro histórico"}
                    </p>
                    <p className="whitespace-pre-wrap break-words">{omitted(choice)}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Los registros conservan su fecha y origen. Los datos administrativos de la ficha no se
                incorporan automáticamente.
              </p>
              <details>
                <summary className="text-primary">Revisar información a excluir</summary>
                <p className="my-2 text-sm">
                  Quitá datos que no deban usarse. La fuente original se conserva; esta preparación no
                  garantiza anonimización automática.
                </p>
                <label className="text-sm">
                  Resumen preparado
                  <Textarea
                    value={draftPrepared}
                    maxLength={20000}
                    onChange={(e) => setDraftPrepared(e.target.value)}
                  />
                </label>
                {Object.values(draft).map((choice) => (
                  <label key={choice.source.consultationId} className="mt-3 block text-sm">
                    {date(choice.source.date)} · Fragmentos exactos a excluir, uno por línea
                    <Textarea
                      value={choice.redactions}
                      onChange={(e) =>
                        setDraft((old) => ({
                          ...old,
                          [choice.source.consultationId]: { ...choice, redactions: e.target.value },
                        }))
                      }
                    />
                  </label>
                ))}
              </details>
            </section>
          </div>
          <footer className="flex flex-wrap justify-between gap-3 border-t p-4">
            <Button variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button
              disabled={busy || !draftPrepared.trim()}
              onClick={() => {
                setSelected(draft)
                setPrepared(draftPrepared)
                onCount?.(Object.keys(draft).length)
                request.current = null
                setDirty(true)
                setOpen(false)
              }}
            >
              {Object.keys(draft).length
                ? `Usar ${Object.keys(draft).length} antecedentes`
                : "Usar solo consulta actual"}
            </Button>
          </footer>
        </DialogContent>
      </Dialog>
    </section>
  )
})
