"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { Check, CircleAlert, LoaderCircle, Mic, Pause, Play, RotateCcw, ShieldCheck, TriangleAlert } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { BUCKET, MAX_SECONDS, SAMPLE_RATE, wav } from "@/lib/voice/audio"
import type { VoiceState } from "@/lib/voice/contracts"
import { useWorkProtection } from "./work-protection"

type Chunk = { index: number; samples: number; bytes: ArrayBuffer; sha256: string }
// Avisos propios por código (consultations.recorder.errors), para decidir sin comparar texto (ADR-042). Un error
// ajeno del navegador conserva su mensaje, como antes.
type RecorderErrorCode = "segment" | "unconfirmed" | "upload" | "capture" | "disconnected" | "denied" | "microphone" | "pausedByTab"
type RecorderError = { code: RecorderErrorCode } | { text: string } | null
class RecorderFailure extends Error {
  constructor(readonly code: RecorderErrorCode) {
    super(code)
  }
}
const failureOf = (e: unknown, fallback: RecorderErrorCode): RecorderError =>
  e instanceof RecorderFailure ? { code: e.code } : e instanceof Error ? { text: e.message } : { code: fallback }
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
  const t = useTranslations("consultations.recorder")
  const db = useMemo(createClient, [])
  const [phase, setPhase] = useState<"ready" | "permission" | "recording" | "paused" | "stopped">("ready")
  const [seconds, setSeconds] = useState(record.segments.reduce((n, x) => n + x.samples / SAMPLE_RATE, 0))
  const [pendingCount, setPendingCount] = useState(0),
    [uploading, setUploading] = useState(false),
    [failure, setFailure] = useState<RecorderError>(null)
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
    if (!r.ok) throw new RecorderFailure("segment")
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
          if (uploadError) throw new RecorderFailure("unconfirmed")
          throw e
        }
        queue.current.shift()
        setPendingCount(queue.current.length)
        setSaved((n) => n + 1)
      }
      if (alive.current) setFailure(null)
    } catch (e) {
      if (alive.current) setFailure(failureOf(e, "upload"))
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
    setFailure(null)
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
      if (!capture.current && !(await begin(cid))) throw new RecorderFailure("capture")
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
            setFailure({ code: "disconnected" })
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
      setFailure(e instanceof DOMException && e.name === "NotAllowedError" ? { code: "denied" } : failureOf(e, "microphone"))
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
        setFailure({ code: "pausedByTab" })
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
  const error = !failure ? "" : "code" in failure ? t(`errors.${failure.code}`) : failure.text
  const status = t(
    expired
      ? "status.expired"
      : error && savingAudio
        ? "status.pendingSave"
        : phase === "recording"
          ? "status.recording"
          : phase === "paused"
            ? "status.paused"
            : phase === "permission"
              ? "status.permission"
              : savingAudio
                ? "status.saving"
                : saved
                  ? "status.recoverable"
                  : "status.ready",
  )
  const pausedByTab = phase === "paused" && !!failure && "code" in failure && failure.code === "pausedByTab"
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0")
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0")
  return (
    <section
      aria-labelledby="grabar-titulo"
      className={cn(
        "rounded-card border bg-surface p-5 shadow-card sm:p-6",
        phase === "recording" ? "border-danger-border" : "border-line",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 id="grabar-titulo" className="text-section">
            {t("title")}
          </h2>
          <p
            role="status"
            className={cn(
              "flex items-center gap-2 text-body font-semibold",
              phase === "recording" ? "text-danger-ink" : phase === "paused" ? "text-caution-ink" : "text-ink",
            )}
          >
            {phase === "recording" ? (
              <span aria-hidden="true" className="relative flex size-3">
                <span className="absolute inline-flex size-full rounded-full bg-danger opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex size-3 rounded-full bg-danger" />
              </span>
            ) : phase === "paused" ? (
              <Pause aria-hidden="true" className="size-4" />
            ) : phase === "permission" || savingAudio ? (
              <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
            ) : (
              <Mic aria-hidden="true" className="size-4 text-ink-muted" />
            )}
            {status}
          </p>
        </div>
        <p
          className={cn(
            "text-[2.75rem] font-semibold leading-none tracking-tight tabular-nums",
            phase === "recording" ? "text-ink" : "text-ink-muted",
          )}
        >
          <span className="sr-only">{`${t("duration")} `}</span>
          {minutes}:{secs}
        </p>
      </div>
      <div className="mt-5 space-y-3">
        {!record.capture_id && !active && (
          <label className="flex min-h-11 items-start gap-3 rounded-control bg-surface-muted p-3 text-body-sm">
            <input
              className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            {t("consent")}
          </label>
        )}
        {pausedByTab ? (
          <div role="alert" className="flex items-start gap-2 rounded-control border border-caution-border bg-caution-soft p-3 text-body-sm">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-caution-ink" />
            <p>{t.rich("pausedByTab", { b: (chunks) => <strong className="font-semibold">{chunks}</strong> })}</p>
          </div>
        ) : (
          error && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink"
            >
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
              <p className="min-w-0 flex-1 font-medium">{error}</p>
              {pendingCount > 0 && (
                <Button variant="outline" disabled={uploading} onClick={() => void upload()}>
                  <RotateCcw aria-hidden="true" />
                  {t("retryUpload")}
                </Button>
              )}
            </div>
          )
        )}
        <div className="flex flex-wrap items-center gap-2">
          {!active && (
            <Button
              className="px-6"
              disabled={
                disabled || !consent || expired || seconds >= MAX_SECONDS || record.capture_sealed || savingAudio
              }
              onClick={() => void start()}
            >
              <Mic aria-hidden="true" />
              {saved ? t("continueRecording") : t("startRecording")}
            </Button>
          )}
          {phase === "recording" && (
            <Button variant="outline" onClick={pause}>
              <Pause aria-hidden="true" />
              {t("pause")}
            </Button>
          )}
          {phase === "paused" && (
            <Button className="px-6" onClick={resume}>
              <Play aria-hidden="true" />
              {t("resume")}
            </Button>
          )}
          {(phase === "recording" || phase === "paused") && (
            <Button variant={phase === "paused" ? "outline" : "default"} className="px-6" onClick={() => void stop()}>
              <Check aria-hidden="true" />
              {t("finishAndPrepare")}
            </Button>
          )}
          {!active && saved > 0 && !savingAudio && (
            <Button variant="outline" disabled={disabled || expired} onClick={() => void finished(next.current)}>
              {t("prepare")}
            </Button>
          )}
        </div>
        {!record.capture_id && !active && !consent && (
          <p className="text-body-sm text-ink-muted">{t("consentHint")}</p>
        )}
        {(phase === "recording" || phase === "paused") && (
          <p className="text-body-sm text-ink-muted">{t("afterFinish")}</p>
        )}
        {savingAudio && (
          <p className="text-body-sm">{t("keepOpen")}</p>
        )}
        {expired && (
          <p className="text-body-sm text-ink-muted">{t("expired")}</p>
        )}
      </div>
      <details className="mt-4 border-t border-line pt-2 text-body-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-brand-ink">
          <ShieldCheck aria-hidden="true" className="size-4" />
          {t("privacyTitle")}
        </summary>
        <ul className="mt-1 max-w-prose list-disc space-y-1 pl-5 text-ink-muted">
          <li>{t("privacy.limit")}</li>
          <li>{t("privacy.retention")}</li>
          <li>{t("privacy.recovery")}</li>
          <li>{t("privacy.hiddenTab")}</li>
        </ul>
      </details>
    </section>
  )
}
