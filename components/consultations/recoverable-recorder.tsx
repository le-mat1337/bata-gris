"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { Mic, Pause, Play, Square, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { BUCKET, MAX_SECONDS, SAMPLE_RATE, wav } from "@/lib/voice/audio"
import type { VoiceState } from "@/lib/voice/contracts"
import { useWorkProtection } from "./work-protection"

type Chunk = { index: number; samples: number; bytes: ArrayBuffer; sha256: string }
export type RecorderProgress = "ready" | "permission" | "recording" | "paused" | "uploading"
export function RecoverableRecorder({
  id,
  record,
  disabled,
  begin,
  finished,
  onActive,
  onProgress,
}: {
  id: string
  record: VoiceState
  disabled: boolean
  begin: (captureId: string) => Promise<boolean>
  finished: (count: number) => Promise<void>
  onActive: (active: boolean) => void
  onProgress?: (progress: RecorderProgress) => void
}) {
  const db = useMemo(createClient, [])
  const [phase, setPhase] = useState<"ready" | "permission" | "recording" | "paused" | "stopped">("ready")
  const [seconds, setSeconds] = useState(record.segments.reduce((n, x) => n + x.samples / SAMPLE_RATE, 0))
  const [pendingCount, setPendingCount] = useState(0),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState("")
  const [consent, setConsent] = useState(!!record.capture_id),
    [saved, setSaved] = useState(record.segments.length)
  const graph = useRef<{ context: AudioContext; node: AudioWorkletNode; stream: MediaStream } | null>(null)
  const capture = useRef(record.capture_id),
    next = useRef(Math.max(-1, ...record.segments.map((x) => x.index)) + 1)
  const queue = useRef<Chunk[]>([]),
    pushing = useRef(false),
    alive = useRef(true),
    epoch = useRef(0)
  const sampleCount = useRef(record.segments.reduce((n, x) => n + x.samples, 0)),
    hashing = useRef(Promise.resolve())
  const stopping = useRef<(() => void) | null>(null),
    actualPhase = useRef(phase)
  const finishRequested = useRef(false),
    finishCallback = useRef(finished)
  useEffect(() => {
    finishCallback.current = finished
  }, [finished])
  const elapsed = useRef(seconds),
    ticker = useRef<ReturnType<typeof setInterval> | null>(null)
  const active = ["permission", "recording", "paused"].includes(phase)
  const progress: RecorderProgress =
    phase === "stopped" ? (pendingCount > 0 || uploading ? "uploading" : "ready") : phase
  useEffect(() => {
    onProgress?.(progress)
  }, [progress, onProgress])
  useEffect(() => () => onProgress?.("ready"), [onProgress])
  useWorkProtection(active || pendingCount > 0 || uploading)
  useEffect(() => {
    onActive(active || pendingCount > 0 || uploading)
  }, [active, pendingCount, uploading, onActive])
  useEffect(() => () => onActive(false), [onActive])
  function change(p: typeof phase) {
    actualPhase.current = p
    setPhase(p)
  }
  function clearTimer() {
    if (ticker.current) clearInterval(ticker.current)
    ticker.current = null
  }
  async function send(method: string, part: Chunk) {
    const r = await fetch(`/api/consultations/${id}/segments`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        captureId: capture.current,
        index: part.index,
        samples: part.samples,
        sha256: part.sha256,
      }),
      signal: AbortSignal.timeout(20000),
    })
    const d = await r.json()
    if (!r.ok) throw Error("No se pudo guardar el audio. Revisá la conexión y mantené esta pestaña abierta.")
    return d
  }
  async function upload() {
    if (pushing.current) return
    pushing.current = true
    setUploading(true)
    try {
      while (queue.current.length && alive.current) {
        const part = queue.current[0],
          reservation = await send("POST", part)
        const { error: uploadError } = await db.storage
          .from(BUCKET)
          .upload(reservation.path, part.bytes, { contentType: "audio/wav", upsert: false })
        // Even an uncertain upload can have succeeded. Commit checks the immutable object.
        try {
          await send("PATCH", part)
        } catch (e) {
          if (uploadError) throw Error("Subida sin confirmar. Revisá la conexión y reintentá.")
          throw e
        }
        queue.current.shift()
        setPendingCount(queue.current.length)
        setSaved((n) => n + 1)
      }
      if (alive.current) setError("")
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : "No se pudo subir el audio")
    } finally {
      pushing.current = false
      if (alive.current) setUploading(false)
      if (alive.current && finishRequested.current && !queue.current.length) {
        finishRequested.current = false
        await finishCallback.current(next.current)
      }
    }
  }
  function release() {
    clearTimer()
    graph.current?.stream.getTracks().forEach((t) => t.stop())
    if (graph.current) {
      graph.current.node.disconnect()
      void graph.current.context.close()
    }
    graph.current = null
  }
  async function stop() {
    if (!graph.current || stopping.current) return
    clearTimer()
    await new Promise<void>((resolve) => {
      stopping.current = resolve
      graph.current!.node.port.postMessage("stop")
    })
    release()
    change("stopped")
    await hashing.current
    finishRequested.current = true
    void upload()
  }
  async function start() {
    if (disabled || !consent || active || elapsed.current >= MAX_SECONDS) return
    const attempt = ++epoch.current
    change("permission")
    setError("")
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      })
      if (!alive.current || epoch.current !== attempt) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const cid = capture.current ?? crypto.randomUUID()
      if (!capture.current && !(await begin(cid))) throw Error("No se pudo iniciar la captura")
      if (!alive.current || epoch.current !== attempt) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      capture.current = cid
      const context = new AudioContext({ sampleRate: SAMPLE_RATE })
      try {
        await context.audioWorklet.addModule("/voice-capture.js")
      } catch (error) {
        await context.close()
        throw error
      }
      if (!alive.current || epoch.current !== attempt) {
        await context.close()
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const node = new AudioWorkletNode(context, "voice-capture"),
        source = context.createMediaStreamSource(stream)
      const mute = context.createGain()
      mute.gain.value = 0
      source.connect(node)
      node.connect(mute)
      mute.connect(context.destination)
      graph.current = { context, node, stream }
      node.port.onmessage = ({ data }) => {
        if (data.samples) {
          const remaining = MAX_SECONDS * SAMPLE_RATE - sampleCount.current
          const samples = (data.samples as Int16Array).subarray(0, Math.max(0, remaining))
          if (!samples.length) return
          sampleCount.current += samples.length
          const index = next.current++,
            bytes = wav(samples)
          hashing.current = hashing.current.then(async () => {
            const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
              .map((x) => x.toString(16).padStart(2, "0"))
              .join("")
            queue.current.push({ index, samples: samples.length, bytes, sha256 })
            setPendingCount(queue.current.length)
            void upload()
          })
        }
        if (data.stopped) {
          stopping.current?.()
          stopping.current = null
        }
      }
      stream.getTracks().forEach((track) =>
        track.addEventListener(
          "ended",
          () => {
            setError("El micrófono se desconectó. Conservamos el audio que ya se guardó.")
            void stop()
          },
          { once: true },
        ),
      )
      await context.resume()
      if (!alive.current || epoch.current !== attempt) {
        release()
        return
      }
      change("recording")
      runTimer()
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop())
      release()
      change("ready")
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "No se autorizó el micrófono. Podés habilitarlo o escribir la consulta."
          : e instanceof Error
            ? e.message
            : "No se pudo iniciar el micrófono",
      )
    }
  }
  function runTimer() {
    clearTimer()
    ticker.current = setInterval(() => {
      elapsed.current++
      setSeconds(elapsed.current)
      if (elapsed.current >= MAX_SECONDS) void stop()
    }, 1000)
  }
  function pause() {
    graph.current?.node.port.postMessage("pause")
    clearTimer()
    change("paused")
  }
  function resume() {
    graph.current?.node.port.postMessage("resume")
    change("recording")
    runTimer()
  }
  useEffect(() => {
    alive.current = true
    const hidden = () => {
      if (document.hidden && actualPhase.current === "recording") {
        pause()
        setError("Grabación pausada al ocultar la pestaña. Volvé para continuar.")
      }
    }
    const leave = () => {
      epoch.current++
      release()
    }
    document.addEventListener("visibilitychange", hidden)
    window.addEventListener("pagehide", leave)
    return () => {
      alive.current = false
      leave()
      document.removeEventListener("visibilitychange", hidden)
      window.removeEventListener("pagehide", leave)
    }
    // Hardware lifetime is scoped to this mounted recorder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const expired = !!record.capture_expires_at && Date.parse(record.capture_expires_at) <= Date.now()
  const savingAudio = phase === "stopped" && (uploading || pendingCount > 0)
  const status = expired
    ? "Audio vencido"
    : error && savingAudio
      ? "Audio pendiente de guardar"
      : phase === "recording"
        ? "Grabando"
        : phase === "paused"
          ? "En pausa"
          : phase === "permission"
            ? "Preparando micrófono…"
            : savingAudio
              ? "Guardando audio…"
              : saved
                ? "Audio recuperable"
                : "Listo para grabar"
  return (
    <section
      className={`rounded-2xl border p-4 shadow-sm sm:p-5 ${phase === "recording" ? "border-rose-200 bg-gradient-to-br from-rose-50 to-white" : "tone-brand voice-panel"}`}
      aria-label="Grabación de consulta"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${phase === "recording" ? "bg-red-50 text-red-700" : "bg-primary/10 text-primary"}`}
          >
            <Mic className="size-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold">Grabar la consulta</h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground" role="status">
              {phase === "recording" && (
                <span aria-hidden="true" className="size-2 rounded-full bg-red-600" />
              )}
              {status}
            </p>
          </div>
        </div>
        <span className="pt-1 font-mono text-2xl tabular-nums sm:text-3xl" aria-label="Duración">
          {Math.floor(seconds / 60)
            .toString()
            .padStart(2, "0")}
          :
          {Math.floor(seconds % 60)
            .toString()
            .padStart(2, "0")}
        </span>
      </div>
      {!record.capture_id && !active && (
        <label className="mt-4 flex items-start gap-3 text-sm leading-relaxed">
          <input
            className="mt-1 size-4 shrink-0 accent-primary"
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          Confirmo el consentimiento para grabar y procesar la consulta.
        </label>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!active && (
          <Button
            disabled={
              disabled ||
              !consent ||
              expired ||
              seconds >= MAX_SECONDS ||
              record.capture_sealed ||
              savingAudio
            }
            onClick={() => void start()}
          >
            <Mic className="mr-2 size-4" />
            {saved ? "Continuar grabación" : "Iniciar grabación"}
          </Button>
        )}
        {phase === "recording" && (
          <Button variant="outline" onClick={pause}>
            <Pause className="mr-2 size-4" />
            Pausar
          </Button>
        )}
        {phase === "paused" && (
          <Button variant="outline" onClick={resume}>
            <Play className="mr-2 size-4" />
            Continuar
          </Button>
        )}
        {(phase === "recording" || phase === "paused") && (
          <Button tone="brand" onClick={() => void stop()}>
            <Square className="mr-2 size-4" />
            Terminar grabación
          </Button>
        )}
        {!active && saved > 0 && !savingAudio && (
          <Button tone="analysis" disabled={disabled || expired} onClick={() => void finished(next.current)}>
            Preparar consulta
          </Button>
        )}
        {pendingCount > 0 && error && (
          <Button variant="outline" disabled={uploading} onClick={() => void upload()}>
            <RotateCcw className="mr-2 size-4" />
            Reintentar subida
          </Button>
        )}
      </div>
      {savingAudio && (
        <p className="mt-3 text-sm text-muted-foreground">
          Mantené esta pestaña abierta hasta que termine de guardarse el audio.
        </p>
      )}
      {expired && (
        <p className="mt-3 text-sm text-muted-foreground">
          El audio temporal venció. Podés completar la consulta por escrito.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <details className="mt-4 text-xs text-muted-foreground">
        <summary className="inline-flex cursor-pointer items-center gap-1 underline decoration-dotted underline-offset-4">
          Privacidad y grabación · hasta 60 minutos
        </summary>
        <p className="mt-2 max-w-prose leading-relaxed">
          El audio es privado y se elimina al guardar la consulta o después de 24 horas desde el inicio. Al
          salir solo se recupera el audio que llegó a guardarse. La grabación se pausa al ocultar esta
          pestaña.
        </p>
      </details>
    </section>
  )
}
