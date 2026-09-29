import { Check, LoaderCircle } from "lucide-react"

type Phase = "ready" | "permission" | "recording" | "paused" | "uploading" | "preparing" | "review" | "manual" | "finalizing" | "saved"

const captions: Record<Phase, string> = {
  ready: "Grabar consulta",
  permission: "Preparando micrófono",
  recording: "Grabando consulta",
  paused: "Grabación en pausa",
  uploading: "Guardando audio",
  preparing: "Preparando consulta",
  review: "Revisar y finalizar",
  manual: "Registro por escrito",
  finalizing: "Finalizando consulta",
  saved: "Consulta guardada",
}
const steps = ["Paciente", "Registrar consulta", "Revisar y finalizar"]

export function ConsultationProgress({ phase }: { phase: Phase }) {
  const saved = phase === "saved"
  const current = ["ready", "permission", "recording", "paused", "uploading", "preparing"].includes(phase) ? 2 : 3
  const working = ["permission", "uploading", "preparing", "finalizing"].includes(phase)

  return <div className="consultation-progress" data-phase={phase}>
    <p className="consultation-progress-caption" role="status" aria-atomic="true">
      {working && <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />}
      {saved && <Check aria-hidden="true" className="size-4 shrink-0" />}
      {saved ? captions[phase] : `Paso ${current} de 3 · ${captions[phase]}`}
    </p>
    <ol className="consultation-progress-steps" aria-label="Pasos de la consulta">
      {steps.map((title, index) => {
        const number = index + 1
        const state = saved || number < current ? "complete" : number === current ? "current" : "pending"
        return <li key={title} className="consultation-progress-step" data-state={state} aria-current={state === "current" ? "step" : undefined}>
          <span className="consultation-progress-marker" aria-hidden="true">
            {state === "complete" ? <Check className="size-5" strokeWidth={2.5} /> : number}
          </span>
          <span className="consultation-progress-label">
            <span className="consultation-progress-title">{title}</span>
            <span className="consultation-progress-state">{state === "complete" ? "Completado" : state === "current" ? "En curso" : "Pendiente"}</span>
          </span>
        </li>
      })}
    </ol>
  </div>
}
