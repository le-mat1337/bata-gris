"use client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { HistorySource, ContextSnapshot } from "@/lib/clinical/contracts"
import { useWorkProtection } from "./work-protection"
export function ClinicalContextSelector({
  id,
  summary,
  summaryVersion,
  onReady,
}: {
  id: string
  summary: string
  summaryVersion: string | null
  onReady: (id: string | null) => void
}) {
  const [items, setItems] = useState<HistorySource[]>([]),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState<Record<string, string>>({}),
    [prepared, setPrepared] = useState(summary),
    [snapshot, setSnapshot] = useState<ContextSnapshot | null>(null),
    [preview, setPreview] = useState<{ system: string; prompt: string } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [operation, setOperation] = useState<string | null>(null),
    [dirty, setDirty] = useState(false)
  useWorkProtection(dirty || busy)
  async function load(p: number) {
    const r = await fetch(`/api/consultations/${id}/context?page=${p}`, { cache: "no-store" })
    const d = await r.json()
    if (!r.ok) throw Error(d.error ?? "No se pudo cargar el contexto")
    setItems((old) => (p ? [...old, ...d.items] : d.items))
    setPage(p)
    setSnapshot(d.context ?? null)
    return d
  }
  useEffect(() => {
    void Promise.resolve()
      .then(() => load(0))
      .catch((e) => setError(e.message))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  function change() {
    onReady(null)
    setPreview(null)
    setOperation(null)
    setDirty(true)
  }
  async function save() {
    setBusy(true)
    setError("")
    const op = operation ?? crypto.randomUUID()
    setOperation(op)
    try {
      const r = await fetch(`/api/consultations/${id}/context`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: op,
          expectedContextId: snapshot?.id ?? null,
          expectedSummaryAt: summaryVersion,
          preparedSummary: prepared,
          references: items
            .filter((x) => x.consultationId in selected)
            .map((x) => ({
              consultationId: x.consultationId,
              signedAt: x.signedAt,
              redactions: selected[x.consultationId].split("\n").filter(Boolean),
            })),
        }),
      })
      const d = await r.json()
      if (!r.ok) throw Error(d.error)
      const refreshResponse = await fetch(`/api/consultations/${id}/context`, { cache: "no-store" })
      if (!refreshResponse.ok) throw Error("No se pudo comprobar el contexto guardado")
      const refreshed = await refreshResponse.json()
      if (refreshed.context?.id !== d.context.id) throw Error("El contexto cambió en otra pestaña")
      setSnapshot(refreshed.context)
      setOperation(null)
      setPreview(refreshed.preview)
      onReady(d.context.id)
      setDirty(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo comprobar el contexto")
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="space-y-3 rounded border p-3">
      <h3 className="font-semibold">Contexto para este análisis</h3>
      <p className="text-sm">
        Seleccioná los antecedentes que querés considerar. También podés confirmar sin antecedentes. Revisá y
        quitá identificadores del texto preparado.
      </p>
      <label className="block">
        Resumen preparado para análisis
        <Textarea
          value={prepared}
          onChange={(e) => {
            change()
            setPrepared(e.target.value)
          }}
        />
      </label>
      {items.map((x) => (
        <details key={x.consultationId} className="rounded border p-2">
          <summary>
            {new Date(x.date).toLocaleDateString("es-AR")} ·{" "}
            {x.kind === "structured" ? "Resultado médico" : "Fuente histórica incierta"}
          </summary>
          <p className="whitespace-pre-wrap break-words">{x.text}</p>
          <label className="block py-3">
            <input
              type="checkbox"
              checked={x.consultationId in selected}
              onChange={(e) => {
                change()
                setSelected((old) => {
                  const next = { ...old }
                  if (e.target.checked) next[x.consultationId] = ""
                  else delete next[x.consultationId]
                  return next
                })
              }}
            />{" "}
            Incluir esta fuente
          </label>
          {x.consultationId in selected && (
            <label>
              Textos exactos a ocultar, uno por línea
              <Textarea
                value={selected[x.consultationId]}
                onChange={(e) => {
                  change()
                  setSelected({ ...selected, [x.consultationId]: e.target.value })
                }}
              />
            </label>
          )}
        </details>
      ))}
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => load(page + 1).catch((e) => setError(e.message))}
      >
        Más antecedentes
      </Button>
      <Button className="h-auto whitespace-normal" disabled={busy} onClick={save}>
        {busy
          ? "Preparando…"
          : Object.keys(selected).length
            ? "Confirmar contexto seleccionado"
            : "Confirmar sin antecedentes"}
      </Button>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <details open>
          <summary>Texto que se enviará al proveedor</summary>
          <pre className="whitespace-pre-wrap break-words text-sm">
            {preview.system}
            {"\n\n"}
            {preview.prompt}
          </pre>
        </details>
      )}
    </section>
  )
}
