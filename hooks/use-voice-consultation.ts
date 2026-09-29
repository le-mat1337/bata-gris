"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { emptyDocument, fingerprint, type Command, type ConsultationDocument, type VoiceState } from "@/lib/voice/contracts"

const LOAD_ERROR = "No se pudo cargar la consulta. Reintentá sin cerrar esta pestaña."
const AUTOSAVE_DELAY_MS = 2000

export function useVoiceConsultation(id: string) {
  const [record, setRecord] = useState<VoiceState | null>(null)
  const [document, setDocument] = useState(emptyDocument)
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [conflict, setConflict] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [activeOperation, setActiveOperation] = useState<Command["kind"] | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const current = useRef<VoiceState | null>(null), local = useRef(document), edit = useRef(0)
  const lastEditAt = useRef(0)
  const pending = useRef<Command | null>(null), running = useRef<Promise<boolean> | null>(null), alive = useRef(true)
  const dirty = !!record && fingerprint(document) !== fingerprint(record.document)
  const adopt = useCallback((next: VoiceState, editedAt?: number) => {
    current.current = next; setRecord(next)
    if (editedAt === undefined || editedAt === edit.current) { local.current = next.document; setDocument(next.document) }
  }, [])
  const reload = useCallback(async (discard = false) => {
    if (running.current || pending.current) return
    try {
      const response = await fetch(`/api/consultations/${id}`, { cache: "no-store", signal: AbortSignal.timeout(15000) })
      const result = await response.json()
      if (!response.ok || !result.record) throw Error("No se pudo cargar la consulta")
      if (!alive.current || running.current || pending.current) return
      const next = result.record as VoiceState
      if (current.current && next.version < current.current.version) return
      setError(previous => previous === LOAD_ERROR ? "" : previous)
      if (discard || !current.current || fingerprint(local.current) === fingerprint(current.current.document)) {
        adopt(next); setConflict(false); if (discard) { setError(""); setSaveFailed(false) }
      } else if (next.version !== current.current.version) {
        setConflict(true); setError("La consulta cambió en otra pestaña. Tu texto sigue aquí; copiá lo que necesites antes de cargar la versión guardada.")
      } else setRecord(next)
    } catch { if (alive.current) setError(LOAD_ERROR) }
  }, [id, adopt])
  useEffect(() => {
    alive.current = true
    const initial = setTimeout(() => void reload(), 0)
    const interval = setInterval(() => void reload(), 3000)
    return () => { alive.current = false; clearTimeout(initial); clearInterval(interval) }
  }, [reload])
  function update(next: ConsultationDocument) { if (!pending.current) setSaveFailed(false); edit.current++; lastEditAt.current = performance.now(); local.current = next; setDocument(next) }
  const execute = useCallback(async (request: Command): Promise<boolean> => {
    if (running.current) return running.current
    const operation = pending.current ?? request, editedAt = edit.current
    pending.current = operation; setBusy(true); setActiveOperation(operation.kind); setError("")
    if (operation.kind === "save") setSaveFailed(false)
    const promise = (async () => {
      try {
        const response = await fetch(`/api/consultations/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(operation), signal: AbortSignal.timeout(20000) })
        const result = await response.json()
        if (!response.ok) {
          if (response.status < 500) { pending.current = null; setUncertain(false) }
          if (response.status === 409 && result.code === "version_conflict") setConflict(true)
          if (result.code === "sources_outdated" && result.record) adopt(result.record, -1)
          const messages: Record<string, string> = {
            version_conflict: "La versión cambió. Tu texto se conserva; cargá la versión guardada antes de continuar.",
            missing_segments: "Todavía falta audio por guardar. Reintentá la subida antes de preparar la consulta.",
            audio_expired: "Venció el audio temporal. El borrador clínico sigue disponible para completarlo manualmente.",
            sources_unavailable: "No se pudieron recuperar los antecedentes seleccionados. Revisá la selección antes de preparar el análisis.",
            sources_outdated: "Un antecedente tiene una versión confirmada más reciente. Actualizá los antecedentes antes de preparar el análisis.",
            invalid_sources: "La selección de antecedentes no es válida para esta consulta.",
            context_changed: "Los antecedentes cambiaron. Volvé a preparar el documento o cancelá los cambios de selección antes de guardar.",
            summary_required: "Completá el resumen clínico antes de guardar la consulta.",
            triage_reason_required: "Agregá el fundamento de la prioridad elegida.",
          }
          throw Error(messages[result.code] ?? result.error ?? "No se pudo completar la operación")
        }
        if (!result.record) throw Error("No se recibió confirmación del guardado")
        pending.current = null; setUncertain(false)
        // Retrying an uncertain save must not discard edits made after that request.
        const preserve = operation.kind === "save" && fingerprint(local.current) !== fingerprint(operation.document)
        adopt(result.record, preserve ? -1 : editedAt)
        return true
      } catch (e) {
        if (operation.kind === "save") setSaveFailed(true)
        setUncertain(!!pending.current); setError(e instanceof Error ? e.message : "No se pudo comprobar el guardado")
        return false
      } finally { running.current = null; setBusy(false); setActiveOperation(null) }
    })()
    running.current = promise
    return promise
  }, [id, adopt])
  const flush = useCallback(async (retrySave = false): Promise<boolean> => {
    if (saveFailed && !retrySave) return false
    if (running.current && !await running.current) return false
    if (pending.current || !current.current || conflict) return false
    if (fingerprint(local.current) === fingerprint(current.current.document)) return true
    return execute({ kind: "save", operationId: crypto.randomUUID(), version: current.current.version, document: structuredClone(local.current) })
  }, [execute, conflict, saveFailed])
  useEffect(() => {
    if (!dirty || busy || uncertain || conflict || saveFailed || record?.final) return
    let timer: ReturnType<typeof setTimeout>
    const saveWhenIdle = () => {
      // Read the latest edit even if an old timer fires before effect cleanup.
      const remaining = lastEditAt.current + AUTOSAVE_DELAY_MS - performance.now()
      if (remaining > 0) { timer = setTimeout(saveWhenIdle, remaining); return }
      if (!running.current && !pending.current) void flush()
    }
    timer = setTimeout(saveWhenIdle, Math.max(0, lastEditAt.current + AUTOSAVE_DELAY_MS - performance.now()))
    return () => clearTimeout(timer)
  }, [document, dirty, busy, uncertain, conflict, saveFailed, record?.final, flush])
  async function command(payload: Omit<Command, "operationId" | "version"> | Record<string, unknown>) {
    if (!await flush() || !current.current) return false
    return execute({ ...payload, operationId: crypto.randomUUID(), version: current.current.version } as Command)
  }
  return { record, document, update, command, dirty, busy, error, conflict, uncertain, reload, activeOperation, saveFailed,
    retry: () => pending.current ? execute(pending.current) : saveFailed ? flush(true) : reload(), flush }
}
