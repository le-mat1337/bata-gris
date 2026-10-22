import Link from "next/link"
import { ArrowLeft, Check, CircleAlert, Clock3, LoaderCircle, Pencil } from "lucide-react"
import { StatusTag } from "@/components/ui/status-tag"
import type { BackTarget } from "@/lib/ui-back"
import { cn } from "@/lib/utils"

export type ConsultationPhase =
  | "ready" | "permission" | "recording" | "paused" | "uploading" | "interrupted"
  | "preparing" | "failed" | "manual" | "review" | "finalizing" | "saved"

const captions: Record<ConsultationPhase, string> = {
  ready: "Grabar consulta",
  permission: "Preparando micrófono",
  recording: "Grabando consulta",
  paused: "Grabación en pausa",
  uploading: "Guardando audio",
  interrupted: "Grabación interrumpida",
  preparing: "Preparando consulta",
  failed: "Documento sin preparar",
  manual: "Registro por escrito",
  review: "Revisar y finalizar",
  finalizing: "Finalizando consulta",
  saved: "Consulta guardada",
}
const STEPS = ["Grabar", "Revisar", "Finalizar"]
const step = (phase: ConsultationPhase) =>
  phase === "saved" ? 3 : phase === "finalizing" ? 2 : ["preparing", "failed", "manual", "review"].includes(phase) ? 1 : 0

function PhaseTag({ phase, correcting }: { phase: ConsultationPhase; correcting: boolean }) {
  const icon = (Icon: typeof Check, spin = false) => <Icon aria-hidden="true" className={spin ? "motion-safe:animate-spin" : undefined} />
  switch (phase) {
    case "recording":
      return <StatusTag tone="danger" icon={<span aria-hidden="true" className="size-2 rounded-full bg-danger" />}>Grabando</StatusTag>
    case "paused":
      return <StatusTag tone="warning" icon={icon(Clock3)}>En pausa</StatusTag>
    case "permission":
      return <StatusTag tone="neutral" icon={icon(LoaderCircle, true)}>Preparando micrófono</StatusTag>
    case "uploading":
      return <StatusTag tone="neutral" icon={icon(LoaderCircle, true)}>Guardando audio</StatusTag>
    case "interrupted":
      return <StatusTag tone="warning" icon={icon(Clock3)}>Interrumpida</StatusTag>
    case "preparing":
      return <StatusTag tone="brand" icon={icon(LoaderCircle, true)}>Preparando</StatusTag>
    case "failed":
      return <StatusTag tone="warning" icon={icon(CircleAlert)}>Sin preparar</StatusTag>
    case "manual":
      return <StatusTag tone="neutral" icon={icon(Pencil)}>Por escrito</StatusTag>
    case "finalizing":
      return <StatusTag tone="brand" icon={icon(LoaderCircle, true)}>Finalizando</StatusTag>
    case "saved":
      return <StatusTag tone="success" icon={icon(Check)}>Confirmada</StatusTag>
    default:
      return correcting ? <StatusTag tone="brand" icon={icon(Pencil)}>Corrección</StatusTag> : null
  }
}

/** Encabezado compacto de la consulta (mockups 09a y 09b): volver, título, estado y los tres pasos en una línea. */
export function ConsultationHeader({ phase, back, correcting = false }: { phase: ConsultationPhase; back: BackTarget; correcting?: boolean }) {
  const current = step(phase)
  const title =
    phase === "saved"
      ? "Consulta confirmada"
      : correcting
        ? "Corregir consulta"
        : phase === "review" || phase === "finalizing"
          ? "Revisar consulta"
          : "Consulta"
  return (
    <header className="voice-head space-y-3" data-phase={phase}>
      <Link href={back.href} className="voice-header-back hidden min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline lg:inline-flex">
        <ArrowLeft aria-hidden="true" className="size-4" />
        {back.label}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-title-sm">{title}</h1>
          <PhaseTag phase={phase} correcting={correcting} />
        </div>
        <ol className="flex flex-wrap items-center gap-2" aria-label="Pasos de la consulta">
          {STEPS.map((label, index) => {
            const done = index < current
            const now = index === current
            return (
              <li key={label} className="flex items-center gap-2" aria-current={now ? "step" : undefined} data-state={done ? "complete" : now ? "current" : "pending"}>
                {index > 0 && <span aria-hidden="true" className="h-px w-5 bg-line-strong" />}
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-6 place-items-center rounded-full border text-meta font-bold tabular-nums",
                    done ? "border-ok-border bg-ok-soft text-ok-ink" : now ? "border-brand bg-brand text-white" : "border-line-strong bg-surface text-ink-muted",
                  )}
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
                </span>
                <span className={cn("text-body-sm", now ? "font-semibold text-ink" : "text-ink-muted")}>
                  <span data-step-title>{label}</span>
                  <span className="sr-only">{done ? " (hecho)" : now ? " (actual)" : ""}</span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <p className="sr-only" role="status" aria-atomic="true">
        {phase === "saved" ? captions[phase] : `Paso ${Math.min(current + 1, 3)} de 3 · ${captions[phase]}`}
      </p>
    </header>
  )
}
