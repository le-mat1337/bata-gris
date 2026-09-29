"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { HistoryCard } from "@/lib/patients/history"
export function ClinicalHistory({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1), [data, setData] = useState<{ rows: HistoryCard[]; total: number } | null>(null), [error, setError] = useState(false), [retry, setRetry] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    fetch(`/api/patients/${patientId}/history`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, status: "all", sort: "latest" }), signal: abort.signal })
      .then(async r => { if (!r.ok) throw Error(); const d = await r.json(); setData(d); setError(false) })
      .catch(() => { if (!abort.signal.aborted) setError(true) })
    return () => abort.abort()
  }, [patientId, page, retry])
  return <div className="space-y-3">{error ? <div role="alert">No se pudo cargar el historial.<Button variant="outline" onClick={() => setRetry(n => n + 1)}>Reintentar</Button></div> : !data ? <p role="status">Cargando historial…</p> : <>
    {!data.rows.length && <p className="text-muted-foreground">Todavía no hay consultas.</p>}
    {data.rows.map(c => <details key={c.id} className="rounded-xl border bg-white p-4"><summary className="cursor-pointer"><span className="font-medium">{new Date(c.created_at).toLocaleDateString("es-AR")} · {c.reason || "Consulta"}</span><Badge className="ml-3" tone={c.status === "validated" ? "success" : "warning"}>{c.status === "validated" ? "Confirmada" : "Pendiente"}</Badge></summary><p className="mt-2 text-sm text-muted-foreground">{c.source}</p>{c.summary.map(s => <section key={s.label} className="mt-4"><h3 className="text-sm font-semibold">{s.label}</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm">{s.text}</p></section>)}<Link className="mt-4 inline-block text-primary underline" href={`/consultations/${c.id}`}>{c.status === "validated" ? "Ver consulta y PDF" : "Continuar consulta"}</Link></details>)}
    <div className="flex items-center justify-between gap-3"><Button variant="outline" disabled={page === 1} onClick={() => { setData(null); setPage(p => p - 1) }}>Anterior</Button><span className="text-sm">Página {page}</span><Button variant="outline" disabled={page * 5 >= data.total} onClick={() => { setData(null); setPage(p => p + 1) }}>Siguiente</Button></div>
  </>}</div>
}
