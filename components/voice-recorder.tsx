"use client"

import { useState, useRef, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { transcribeAudio } from "@/lib/transcription"
import {
  audioExtension,
  microphoneError,
  MAX_AUDIO_BYTES,
  MAX_CAPTURE_SECONDS,
  RECORDING_MIMES,
} from "@/lib/audio"

type State = "ready" | "permission" | "recording" | "paused" | "stopping" | "audio" | "transcribing" | "error"
const labels: Record<State, string> = {
  ready: "Listo para grabar",
  permission: "Solicitando permiso al micrófono…",
  recording: "Grabando",
  paused: "Pausado",
  stopping: "Preparando audio…",
  audio: "Audio listo",
  transcribing: "Transcribiendo…",
  error: "Revisá el aviso antes de continuar",
}
interface VoiceRecorderProps {
  onTranscription: (text: string, meta: { durationSeconds: number }) => void
  onWorkChange?: (active: boolean) => void
  onCaptureChange?: (active: boolean) => void
  disabled?: boolean
}

export function VoiceRecorder({
  onTranscription,
  onWorkChange,
  onCaptureChange,
  disabled = false,
}: VoiceRecorderProps) {
  const [state, setState] = useState<State>("ready")
  const phase = useRef<State>("ready")
  const [seconds, setSeconds] = useState(0)
  const duration = useRef(0)
  const [audio, setAudio] = useState<Blob | null>(null)
  const playback = useRef<HTMLAudioElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  const generation = useRef(0)
  const stream = useRef<MediaStream | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const bytes = useRef(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const request = useRef<AbortController | null>(null)
  const transition = (next: State) => {
    phase.current = next
    setState(next)
  }
  const clearTimer = () => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
  }
  const releaseTracks = () => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
  }

  useEffect(() => {
    const element = playback.current
    if (!audio || !element) return
    const url = URL.createObjectURL(audio)
    element.src = url
    return () => {
      element.pause()
      element.removeAttribute("src")
      element.load()
      URL.revokeObjectURL(url)
    }
  }, [audio])

  useEffect(() => {
    onWorkChange?.(
      !!audio || ["permission", "recording", "paused", "stopping", "transcribing"].includes(state),
    )
    onCaptureChange?.(["permission", "recording", "paused", "stopping", "transcribing"].includes(state))
  }, [state, audio, onWorkChange, onCaptureChange])

  useEffect(() => {
    alive.current = true
    const release = () => {
      alive.current = false
      generation.current++
      clearTimer()
      request.current?.abort()
      const current = recorder.current
      if (current) {
        current.ondataavailable = null
        current.onstop = null
        current.onerror = null
        if (current.state !== "inactive") current.stop()
      }
      releaseTracks()
      chunks.current = []
    }
    const discard = () => {
      release()
      setAudio(null)
      setSeconds(0)
      duration.current = 0
      transition("ready")
      setError(null)
      onWorkChange?.(false)
    }
    const restore = (event: PageTransitionEvent) => {
      // BFCache no es recuperación de audio: pagehide ya descartó el material.
      if (event.persisted) alive.current = true
    }
    const hidden = () => {
      if (document.visibilityState !== "hidden") return
      // Permiso tardío: invalidar la solicitud aunque el navegador no permita cancelarla.
      if (phase.current === "permission") {
        generation.current++
        transition("error")
        setError(
          "Se interrumpió la solicitud de micrófono. Volvé a iniciar cuando esta pestaña esté visible.",
        )
      }
      const current = recorder.current
      if (current && ["recording", "paused"].includes(current.state)) {
        transition("stopping")
        clearTimer()
        setError(
          "La grabación se detuvo al ocultar la pestaña. Revisá el material disponible; no se graba en segundo plano.",
        )
        current.stop()
        releaseTracks()
      }
    }
    window.addEventListener("batagris:leave", discard)
    window.addEventListener("pagehide", discard)
    window.addEventListener("pageshow", restore)
    document.addEventListener("visibilitychange", hidden)
    return () => {
      release()
      onWorkChange?.(false)
      window.removeEventListener("batagris:leave", discard)
      window.removeEventListener("pagehide", discard)
      window.removeEventListener("pageshow", restore)
      document.removeEventListener("visibilitychange", hidden)
    }
  }, [onWorkChange])

  const stop = (message?: string) => {
    if (!["recording", "paused"].includes(phase.current)) return
    transition("stopping")
    clearTimer()
    if (message) setError(message)
    if (recorder.current?.state !== "inactive") recorder.current?.stop()
    releaseTracks()
  }

  const start = async () => {
    if (disabled || !alive.current || !["ready", "audio", "error"].includes(phase.current)) return
    if (audio && !window.confirm("¿Descartar el audio temporal y empezar otra grabación?")) return
    const token = ++generation.current
    transition("permission")
    setError(null)
    try {
      if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia)
        throw new DOMException("", "NotSupportedError")
      const mime =
        typeof MediaRecorder.isTypeSupported === "function"
          ? RECORDING_MIMES.find((m) => MediaRecorder.isTypeSupported(m))
          : undefined
      if (typeof MediaRecorder.isTypeSupported === "function" && !mime)
        throw new DOMException("", "NotSupportedError")
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      })
      if (!alive.current || token !== generation.current) {
        acquired.getTracks().forEach((t) => t.stop())
        return
      }
      stream.current = acquired
      const current = new MediaRecorder(acquired, mime ? { mimeType: mime } : undefined)
      if (current.mimeType && !audioExtension(current.mimeType))
        throw new DOMException("", "NotSupportedError")
      recorder.current = current
      chunks.current = []
      bytes.current = 0
      current.ondataavailable = (event) => {
        if (!alive.current || token !== generation.current || !event.data.size) return
        chunks.current.push(event.data)
        bytes.current += event.data.size
        if (bytes.current >= MAX_AUDIO_BYTES)
          stop(
            "Se alcanzó el límite de tamaño. Si el audio supera 4 MB no podrá enviarse; podés escribir la consulta.",
          )
      }
      current.onstop = () => {
        clearTimer()
        releaseTracks()
        if (!alive.current || token !== generation.current) return
        const blob = new Blob(chunks.current, { type: current.mimeType || chunks.current[0]?.type || mime })
        chunks.current = []
        if (!blob.size) {
          transition("error")
          setError("No se capturó audio. Revisá el micrófono y reintentá.")
          return
        }
        setAudio(blob)
        transition(blob.size > MAX_AUDIO_BYTES ? "error" : "audio")
        if (blob.size > MAX_AUDIO_BYTES)
          setError(
            "El audio supera 4 MB y no puede enviarse. Sigue en memoria; podés escribir la consulta o confirmar otra grabación.",
          )
      }
      current.onerror = () => {
        setError("El dispositivo interrumpió la grabación. El audio disponible puede estar incompleto.")
        clearTimer()
        releaseTracks()
        if (current.state !== "inactive") current.stop()
      }
      acquired
        .getTracks()
        .forEach((t) =>
          t.addEventListener("ended", () =>
            stop("Se desconectó el micrófono. El audio disponible puede estar incompleto."),
          ),
        )
      current.start(1000)
      setAudio(null)
      duration.current = 0
      setSeconds(0)
      transition("recording")
      timer.current = setInterval(() => {
        if (phase.current !== "recording") return
        duration.current++
        setSeconds(duration.current)
        if (duration.current >= MAX_CAPTURE_SECONDS)
          stop("Se alcanzó el máximo de 8 horas de captura. Revisá el audio disponible.")
      }, 1000)
    } catch (failure) {
      if (token !== generation.current) return
      releaseTracks()
      clearTimer()
      if (alive.current) {
        transition("error")
        setError(microphoneError(failure))
      }
    }
  }

  const pause = () => {
    const current = recorder.current
    if (!current) return
    try {
      if (phase.current === "recording" && current.state === "recording") {
        current.pause()
        transition("paused")
      } else if (phase.current === "paused" && current.state === "paused") {
        current.resume()
        transition("recording")
      }
    } catch {
      stop("Se interrumpió la captura. Revisá el audio disponible.")
    }
  }
  const transcribe = async () => {
    if (disabled || !audio || !["audio", "error"].includes(phase.current) || audio.size > MAX_AUDIO_BYTES)
      return
    transition("transcribing")
    setError(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const text = await transcribeAudio(audio, controller.signal)
      if (alive.current && !controller.signal.aborted) {
        transition("audio")
        onTranscription(text, { durationSeconds: duration.current })
      }
    } catch (failure) {
      if (alive.current && !controller.signal.aborted) {
        transition("error")
        setError(failure instanceof Error ? failure.message : "No se pudo transcribir. Podés reintentar.")
      }
    }
  }
  const active = state === "recording" || state === "paused"
  return (
    <Card className="border-0 shadow-none">
      <CardContent className="space-y-5">
        <p role="status" className="text-center font-medium">
          {labels[state]}
        </p>
        <p className="text-center font-mono text-5xl tabular-nums">
          {Math.floor(seconds / 60)
            .toString()
            .padStart(2, "0")}
          :{(seconds % 60).toString().padStart(2, "0")}
        </p>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          {active ? (
            <>
              <Button variant="outline" onClick={pause}>
                {state === "paused" ? "Reanudar" : "Pausar"}
              </Button>
              <Button variant="destructive" onClick={() => stop()}>
                Detener
              </Button>
            </>
          ) : (
            <Button onClick={start} disabled={disabled || !["ready", "audio", "error"].includes(state)}>
              {audio ? "Nueva grabación" : "Iniciar grabación"}
            </Button>
          )}
          {audio && !active && (
            <Button
              onClick={transcribe}
              disabled={disabled || !["audio", "error"].includes(state) || audio.size > MAX_AUDIO_BYTES}
            >
              {state === "transcribing"
                ? "Transcribiendo…"
                : state === "error"
                  ? "Reintentar transcripción"
                  : "Transcribir audio"}
            </Button>
          )}
        </div>
        {audio && !active && (
          <div className="space-y-2">
            <p id="recording-playback-label" className="text-sm font-medium">
              Escuchá la grabación antes de transcribir
            </p>
            <audio
              controls
              preload="metadata"
              ref={playback}
              aria-labelledby="recording-playback-label"
              className="w-full min-w-0"
            />
          </div>
        )}
        <p className="text-center text-sm text-muted-foreground">
          Máximo 4 MB. Mantené esta pestaña visible mientras grabás.
        </p>
        <details className="text-sm text-muted-foreground">
          <summary className="min-h-11 py-3 text-primary">Detalles de la grabación</summary>
          <p>
            Máximo 4 MB por audio; la duración disponible depende del formato. La captura se detiene al
            alcanzar ese tamaño o 8 horas, lo que ocurra primero. Un último fragmento puede superar el límite
            y no podrá enviarse.
          </p>
          <p className="text-sm text-muted-foreground">
            Mantené esta pestaña visible. Una interrupción puede dejar audio incompleto. Audio y transcripción
            solo viven en esta pestaña: se pierden al salir o recargar. No se garantiza grabación en segundo
            plano.
          </p>
        </details>
      </CardContent>
    </Card>
  )
}
