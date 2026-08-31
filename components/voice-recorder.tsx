"use client"

import { useState, useRef, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Mic, Square, Play, Pause, AlertTriangle } from "lucide-react"
import { transcribeAudio } from "@/lib/transcription"

interface VoiceRecorderProps {
  /**
   * Recibe el texto crudo devuelto por /api/transcriptions y la métrica técnica
   * de la grabación (duración aproximada en segundos). La duración NO es dato
   * clínico ni se persiste el audio: es solo métrica de uso (Sesión 14).
   */
  onTranscription: (text: string, meta: { durationSeconds: number }) => void
  /** Bloquea el inicio de grabación (p. ej. hasta confirmar consentimiento). */
  disabled?: boolean
}

// Chrome/Firefox suelen grabar WebM/Opus; Safari (especialmente iOS) usa
// MP4/AAC. Elegimos un formato que el navegador declare soportar y luego
// preservamos el MIME real hasta el endpoint de transcripción.
function getSupportedMimeType() {
  if (typeof MediaRecorder.isTypeSupported !== "function") return undefined

  const candidates = [
    "audio/webm;codecs=opus",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
  ]

  return candidates.find((mimeType) => MediaRecorder.isTypeSupported(mimeType))
}

export function VoiceRecorder({ onTranscription, disabled = false }: VoiceRecorderProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [])

  const startRecording = async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 44100,
        },
      })

      const supportedMimeType = getSupportedMimeType()
      const mediaRecorder = supportedMimeType
        ? new MediaRecorder(stream, { mimeType: supportedMimeType })
        : new MediaRecorder(stream)

      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      mediaRecorder.onstop = () => {
        const mimeType = mediaRecorder.mimeType || chunksRef.current[0]?.type
        const blob = new Blob(chunksRef.current, { type: mimeType })
        setAudioBlob(blob)
        stream.getTracks().forEach((track) => track.stop())
      }

      mediaRecorder.start(1000) // Collect data every second
      setIsRecording(true)
      setRecordingTime(0)
      setAudioBlob(null)

      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1)
      }, 1000)
    } catch {
      setError("No se pudo acceder al micrófono. Verifique los permisos del navegador.")
    }
  }

  const pauseRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      if (isPaused) {
        mediaRecorderRef.current.resume()
        timerRef.current = setInterval(() => {
          setRecordingTime((prev) => prev + 1)
        }, 1000)
      } else {
        mediaRecorderRef.current.pause()
        if (timerRef.current) clearInterval(timerRef.current)
      }
      setIsPaused(!isPaused)
    }
  }

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
      setIsPaused(false)
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }

  const handleTranscribe = async () => {
    if (!audioBlob) return

    setIsTranscribing(true)
    setError(null)
    try {
      const text = await transcribeAudio(audioBlob)
      // recordingTime acumula solo el tiempo grabado (excluye pausas). Métrica
      // técnica de uso; el audio nunca se guarda.
      onTranscription(text, { durationSeconds: recordingTime })
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo transcribir el audio")
    } finally {
      setIsTranscribing(false)
    }
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mic className="h-5 w-5" />
          Grabación de la consulta
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="text-center">
          <div className="text-6xl font-mono font-bold text-primary mb-4">{formatTime(recordingTime)}</div>

          <div className="flex items-center justify-center gap-2 mb-4">
            {isRecording && (
              <Badge variant={isPaused ? "secondary" : "destructive"} className="animate-pulse">
                {isPaused ? "PAUSADO" : "GRABANDO"}
              </Badge>
            )}
            {audioBlob && !isRecording && <Badge variant="outline">Audio listo para transcribir</Badge>}
          </div>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex justify-center gap-4">
          {!isRecording ? (
            <Button
              onClick={startRecording}
              size="lg"
              className="bg-red-600 hover:bg-red-700"
              disabled={disabled || isTranscribing}
            >
              <Mic className="h-5 w-5 mr-2" />
              Iniciar Grabación
            </Button>
          ) : (
            <>
              <Button onClick={pauseRecording} size="lg" variant="outline">
                {isPaused ? <Play className="h-5 w-5 mr-2" /> : <Pause className="h-5 w-5 mr-2" />}
                {isPaused ? "Reanudar" : "Pausar"}
              </Button>
              <Button onClick={stopRecording} size="lg" variant="destructive">
                <Square className="h-5 w-5 mr-2" />
                Detener
              </Button>
            </>
          )}
        </div>

        {audioBlob && !isRecording && (
          <div className="text-center">
            <Button
              onClick={handleTranscribe}
              disabled={isTranscribing}
              size="lg"
            >
              {isTranscribing ? "Transcribiendo..." : "Transcribir Audio"}
            </Button>
          </div>
        )}

        <div className="text-sm text-gray-500 text-center">
          <p>• El audio no se almacena: se usa solo para generar la transcripción</p>
          <p>• Hable claramente y mantenga un volumen adecuado</p>
          <p>• La grabación se puede pausar y reanudar según sea necesario</p>
        </div>
      </CardContent>
    </Card>
  )
}
