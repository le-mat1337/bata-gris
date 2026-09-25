"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { partialReviewResponseSchema, type PartialReview, type PartialReviewOperation, type PartialReviewResponse, type ReviewToken } from "@/lib/schemas/partial-review"
import { sameReview } from "@/lib/consultations/partial-review"

type Mode = "loading" | "disabled" | "ready" | "blocked"
const empty: PartialReview = { schemaVersion: "partial-review.v1", sections: [], validationNotes: "" }
const tokenOf = (r: PartialReviewResponse): ReviewToken | null => r.state === "active" && r.generation
  ? { generation: r.generation, version: r.version, originalRef: r.originalRef } : null

/** Una cola en memoria por pestaña. Un fallo de escritura exige lectura y elección;
 * no se reintenta ni se almacena contenido fuera del servidor autorizado. */
export function usePartialReview({ id, content, apply, paused, onValidated }: {
  id: string; content: PartialReview; apply: (response: PartialReviewResponse) => void;
  paused: boolean; onValidated: () => void;
}) {
  const [mode, setMode] = useState<Mode>("loading")
  const [remote, setRemote] = useState<PartialReviewResponse | null>(null)
  const [candidate, setCandidate] = useState<PartialReviewResponse | null>(null)
  const [destructive, setDestructive] = useState(false)
  const [expiring, setExpiring] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("Comprobando revisión pendiente…")
  const [baseline, setBaseline] = useState<PartialReview | null>(null)
  const current = useRef({ content, apply, paused, onValidated })
  const state = useRef({ mode, remote, baseline })
  const inFlight = useRef(false)
  const uncertain = useRef<PartialReviewOperation | null>(null)
  const times = useRef({ first: 0, last: 0 })
  const [initialContent] = useState(content)
  const initial = useRef(content)
  const mounted = useRef(true)
  useEffect(() => { current.current = { content, apply, paused, onValidated } }, [content, apply, paused, onValidated])
  useEffect(() => { state.current = { mode, remote, baseline } }, [mode, remote, baseline])
  const setStatus = useCallback((next: Mode) => { state.current.mode = next; setMode(next) }, [])
  const remember = useCallback((value: PartialReviewResponse, saved: PartialReview | null) => {
    state.current.remote = value; state.current.baseline = saved
    setRemote(value); setBaseline(saved)
  }, [])
  const fetchState = useCallback(async (operation?: PartialReviewOperation) => {
    const response = await fetch(`/api/consultations/${id}/review`, {
      method: operation ? "POST" : "GET", cache: "no-store",
      ...(operation ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(operation) } : {}),
      signal: AbortSignal.timeout(20000),
    }).catch(() => {
      throw new Error("No se pudo comprobar el guardado. Conservá esta pestaña y consultá el estado antes de repetir.")
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      if (!operation && response.status === 503 && data?.code === "disabled") return null
      throw new Error(response.status === 401
        ? "Volvé a ingresar. El trabajo no confirmado sigue en esta pestaña; no cierres ni recargues."
        : response.status === 409 ? "La revisión cambió o venció. Consultá la versión guardada para comparar."
        : "No se pudo comprobar el guardado. Conservá esta pestaña y consultá el estado antes de repetir.")
    }
    const parsed = partialReviewResponseSchema.safeParse(data)
    if (!parsed.success) throw new Error("Respuesta incompleta. Consultá el estado antes de repetir.")
    return parsed.data
  }, [id])
  const read = useCallback(async (first = false) => {
    if (inFlight.current) return
    inFlight.current = true; setBusy(true)
    const before = current.current.content
    try {
      const result = await fetchState()
      if (!mounted.current) return
      if (!result) {
        // No convertir una escritura incierta en modo local ni habilitar otra.
        if (uncertain.current) throw new Error("El guardado sigue sin confirmar. Conservá esta pestaña.")
        setStatus("disabled"); setMessage("La recuperación no está habilitada. La revisión se conserva solo en esta pestaña.")
        return
      }
      if (result.state === "validated") { current.current.onValidated(); return }
      const pending = uncertain.current
      if (pending && result.operationId === pending.operationId && result.state === "active" &&
        (pending.kind === "create" || pending.kind === "save") && sameReview(result.content, pending.content)) {
        uncertain.current = null; remember(result, pending.content); setCandidate(null); setStatus("ready")
        setMessage("Guardado confirmado al consultar el servidor.")
      } else if (pending?.kind === "discard" && result.state === "discarded" && result.generation === pending.generation && result.version === pending.version) {
        uncertain.current = null; remember(result, null); setCandidate(result); setStatus("blocked")
        setMessage("Descarte confirmado. El análisis original sigue disponible.")
      } else if (first && sameReview(before, initial.current) && sameReview(current.current.content, before)) {
        remember(result, result.content ?? before)
        if (result.state === "active" && result.content) {
          current.current.apply(result); setStatus("ready"); setMessage("Se recuperó una revisión pendiente, sin confirmar.")
        } else if (result.state === "empty") { current.current.apply(result); setStatus("ready"); setMessage("Los cambios se guardarán como revisión pendiente.") }
        else { setStatus("blocked"); setCandidate(result); setMessage("La revisión pendiente venció o fue descartada. El análisis original sigue disponible.") }
      } else {
        setCandidate(result); setStatus("blocked")
        setMessage(result.state === "active" || result.state === "empty"
          ? "Compará la versión guardada y elegí cómo continuar. Tus cambios locales se conservaron."
          : "El ciclo está cerrado o vencido. El texto local sigue visible; no se enviará a un ciclo nuevo.")
      }
    } catch (cause) {
      if (mounted.current) { setStatus("blocked"); setMessage(cause instanceof Error ? cause.message : "No se pudo recuperar la revisión") }
    } finally { inFlight.current = false; if (mounted.current) setBusy(false) }
  }, [fetchState, remember, setStatus])
  useEffect(() => {
    mounted.current = true
    const timer = setTimeout(() => void read(true), 0)
    return () => { mounted.current = false; clearTimeout(timer) }
  }, [read])

  const write = useCallback(async (operation: PartialReviewOperation) => {
    if (inFlight.current || uncertain.current) return null
    inFlight.current = true; setBusy(true); setMessage("Guardando revisión pendiente")
    uncertain.current = operation
    try {
      const result = await fetchState(operation)
      if (!result || !mounted.current) return null
      if ((operation.kind === "save" || operation.kind === "create") &&
        (result.operationId !== operation.operationId || result.state !== "active" || !sameReview(result.content, operation.content)))
        throw new Error("No se pudo confirmar la operación. Consultá el estado guardado.")
      if (operation.kind === "discard" && (result.state !== "discarded" || result.generation !== operation.generation || result.version !== operation.version))
        throw new Error("No se pudo confirmar el descarte. Consultá el estado guardado.")
      uncertain.current = null
      remember(result, result.content)
      setCandidate(null)
      setStatus(result.state === "active" ? "ready" : "blocked")
      if (result.state === "active") setMessage(`Revisión pendiente guardada a las ${new Date(result.savedAt!).toLocaleTimeString()}`)
      else { setCandidate(result); setMessage("Revisión descartada. El análisis original sigue disponible.") }
      times.current.first = 0
      return result
    } catch (cause) {
      if (mounted.current) { setStatus("blocked"); setMessage(`No se pudo guardar. ${cause instanceof Error ? cause.message : "Consultá el estado antes de repetir."}`) }
      return null
    } finally { inFlight.current = false; if (mounted.current) setBusy(false) }
  }, [fetchState, remember, setStatus])

  const save = useCallback(async (): Promise<ReviewToken | null> => {
    const { mode: m, remote: r, baseline: saved } = state.current
    if (m !== "ready" || !r || inFlight.current || uncertain.current) return null
    if (r.state === "active" && sameReview(saved, current.current.content)) return tokenOf(r)
    const op: PartialReviewOperation = r.state === "empty"
      ? { kind: "create", operationId: crypto.randomUUID(), previousGeneration: null, originalRef: r.originalRef, content: current.current.content }
      : { kind: "save", operationId: crypto.randomUUID(), ...tokenOf(r)!, content: current.current.content }
    const result = await write(op)
    return result && sameReview(result.content, current.current.content) ? tokenOf(result) : null
  }, [write])

  useEffect(() => {
    if (!sameReview(content, baseline)) {
      times.current.last = Date.now()
      if (!times.current.first) times.current.first = times.current.last
    } else times.current.first = 0
  }, [content, baseline])
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now()
      if (!current.current.paused && times.current.first &&
        (now - times.current.last >= 2000 || now - times.current.first >= 15000)) void save()
    }, 250)
    return () => clearInterval(timer)
  }, [save])
  // El servidor es autoridad; el timer usa su intervalo y fuerza lectura al vencer.
  useEffect(() => {
    if (mode !== "ready" || !remote?.expiresAt) return
    const remaining = new Date(remote.expiresAt).getTime() - new Date(remote.serverNow).getTime()
    const warning = setTimeout(() => setExpiring(true), Math.max(0, remaining - 86400000))
    const resetWarning = setTimeout(() => setExpiring(remaining <= 86400000), 0)
    const timer = setTimeout(() => {
      setStatus("blocked"); setMessage("La revisión pendiente venció. El análisis original sigue disponible. Conservá el texto local mientras decidís.")
      void read()
    }, Math.max(0, Math.min(remaining, 2147483647)))
    return () => { clearTimeout(timer); clearTimeout(warning); clearTimeout(resetWarning) }
  }, [mode, remote, read, setStatus])

  const resolve = (keepLocal: boolean) => {
    if (!candidate || busy || !["active", "empty"].includes(candidate.state)) return
    // Lectura explícita + elección autoriza una operación NUEVA; nunca retry de la incierta.
    uncertain.current = null
    if (!keepLocal && candidate.content) current.current.apply(candidate)
    if (!keepLocal && !candidate.content) current.current.apply({ ...candidate, content: empty })
    remember(candidate, candidate.content ?? empty); setCandidate(null); setStatus("ready")
    setMessage(keepLocal ? "Se conservaron tus cambios. Se guardarán contra la versión comparada." : "Se cargó la versión guardada.")
  }
  const restart = async () => {
    if (!candidate || !["discarded", "expired"].includes(candidate.state) || busy) return
    uncertain.current = null
    setDestructive(true)
    const result = await write({ kind: "create", operationId: crypto.randomUUID(), previousGeneration: candidate.generation,
      originalRef: candidate.originalRef, content: empty })
    if (result) current.current.apply(result)
    setDestructive(false)
  }
  const discard = async () => {
    const r = state.current.remote
    if (!r || !tokenOf(r) || busy || mode !== "ready") return
    setDestructive(true)
    const result = await write({ kind: "discard", operationId: crypto.randomUUID(), ...tokenOf(r)! })
    if (result) current.current.apply({ ...result, content: empty })
    setDestructive(false)
  }
  const dirty = !sameReview(content, baseline)
  return { mode, remote, candidate, busy, dirty, expiring, destructive, message, save, read: () => read(), resolve, restart, discard,
    protected: mode === "disabled" ? !sameReview(content, initialContent) : dirty || busy || mode === "blocked" || mode === "loading" }
}
