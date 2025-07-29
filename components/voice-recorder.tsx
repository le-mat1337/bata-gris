"use client"

import { useState, useRef, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Mic, Square, Play, Pause } from "lucide-react"
import { transcribeAudio } from "@/lib/transcription"

interface VoiceRecorderProps {
  onSessionStart: (sessionId: string) => void
  onTranscriptionComplete: (data: any) => void
}

export function VoiceRecorder({ onSessionStart, onTranscriptionComplete }: VoiceRecorderProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null)
  const [isTranscribing, setIsTranscribing] = useState(false)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [])

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 44100,
        },
      })

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: "audio/webm;codecs=opus",
      })

      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" })
        setAudioBlob(blob)
        stream.getTracks().forEach((track) => track.stop())
      }

      mediaRecorder.start(1000) // Collect data every second
      setIsRecording(true)
      setRecordingTime(0)

      const sessionId = `session_${Date.now()}`
      onSessionStart(sessionId)

      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1)
      }, 1000)
    } catch (error) {
      console.error("Error accessing microphone:", error)
      alert("Error al acceder al micrófono. Verifique los permisos.")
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
    try {
      const transcriptionResult = await transcribeAudio(audioBlob)
      onTranscriptionComplete(transcriptionResult)
    } catch (error) {
      console.error("Error transcribing audio:", error)
      alert("Error al transcribir el audio")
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
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mic className="h-5 w-5" />
          Grabación de Consulta Médica
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="text-center">
          <div className="text-6xl font-mono font-bold text-blue-600 mb-4">{formatTime(recordingTime)}</div>

          <div className="flex items-center justify-center gap-2 mb-4">
            {isRecording && (
              <Badge variant={isPaused ? "secondary" : "destructive"} className="animate-pulse">
                {isPaused ? "PAUSADO" : "GRABANDO"}
              </Badge>
            )}
            {audioBlob && !isRecording && <Badge variant="outline">Audio listo para transcribir</Badge>}
          </div>
        </div>

        <div className="flex justify-center gap-4">
          {!isRecording ? (
            <Button onClick={startRecording} size="lg" className="bg-red-600 hover:bg-red-700">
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
              className="bg-blue-600 hover:bg-blue-700"
            >
              {isTranscribing ? "Transcribiendo..." : "Transcribir Audio"}
            </Button>
          </div>
        )}

        <div className="text-sm text-gray-500 text-center">
          <p>• Asegúrese de que el micrófono esté funcionando correctamente</p>
          <p>• Hable claramente y mantenga un volumen adecuado</p>
          <p>• La grabación se puede pausar y reanudar según sea necesario</p>
        </div>
      </CardContent>
    </Card>
  )
}
