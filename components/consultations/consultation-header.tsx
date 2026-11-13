import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowLeft, Check, CircleAlert, Clock3, LoaderCircle, Pencil } from "lucide-react"
import { StatusTag } from "@/components/ui/status-tag"
import type { BackTarget } from "@/lib/ui-back"
import { cn } from "@/lib/utils"

export type ConsultationPhase =
  | "ready" | "permission" | "recording" | "paused" | "uploading" | "interrupted"
  | "preparing" | "failed" | "manual" | "review" | "finalizing" | "saved"

// Pasos de la consulta; el rótulo sale de consultations.header.steps.<paso> (ADR-042).
const STEPS = ["record", "review", "finish"] as const
const step = (phase: ConsultationPhase) =>
  phase === "saved" ? 3 : phase === "finalizing" ? 2 : ["preparing", "failed", "manual", "review"].includes(phase) ? 1 : 0

function PhaseTag({ phase, correcting }: { phase: ConsultationPhase; correcting: boolean }) {
  const t = useTranslations("consultations.header.tags")
  const icon = (Icon: typeof Check, spin = false) => <Icon aria-hidden="true" className={spin ? "motion-safe:animate-spin" : undefined} />
  switch (phase) {
    case "recording":
      return <StatusTag tone="danger" icon={<span aria-hidden="true" className="size-2 rounded-full bg-danger" />}>{t("recording")}</StatusTag>
    case "paused":
      return <StatusTag tone="warning" icon={icon(Clock3)}>{t("paused")}</StatusTag>
    case "permission":
      return <StatusTag tone="neutral" icon={icon(LoaderCircle, true)}>{t("permission")}</StatusTag>
    case "uploading":
      return <StatusTag tone="neutral" icon={icon(LoaderCircle, true)}>{t("uploading")}</StatusTag>
    case "interrupted":
      return <StatusTag tone="warning" icon={icon(Clock3)}>{t("interrupted")}</StatusTag>
    case "preparing":
      return <StatusTag tone="brand" icon={icon(LoaderCircle, true)}>{t("preparing")}</StatusTag>
    case "failed":
      return <StatusTag tone="warning" icon={icon(CircleAlert)}>{t("failed")}</StatusTag>
    case "manual":
      return <StatusTag tone="neutral" icon={icon(Pencil)}>{t("manual")}</StatusTag>
    case "finalizing":
      return <StatusTag tone="brand" icon={icon(LoaderCircle, true)}>{t("finalizing")}</StatusTag>
    case "saved":
      return <StatusTag tone="success" icon={icon(Check)}>{t("saved")}</StatusTag>
    default:
      return correcting ? <StatusTag tone="brand" icon={icon(Pencil)}>{t("correcting")}</StatusTag> : null
  }
}

/** Encabezado compacto de la consulta (mockups 09a y 09b): volver, título, estado y los tres pasos en una línea. */
export function ConsultationHeader({ phase, back, correcting = false }: { phase: ConsultationPhase; back: BackTarget; correcting?: boolean }) {
  const t = useTranslations("consultations.header")
  const current = step(phase)
  const title =
    phase === "saved"
      ? t("titles.saved")
      : correcting
        ? t("titles.correcting")
        : phase === "review" || phase === "finalizing"
          ? t("titles.review")
          : t("titles.default")
  const caption = t(`captions.${phase}`)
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
        <ol className="flex flex-wrap items-center gap-2" aria-label={t("stepsLabel")}>
          {STEPS.map((key, index) => {
            const done = index < current
            const now = index === current
            return (
              <li key={key} className="flex items-center gap-2" aria-current={now ? "step" : undefined} data-state={done ? "complete" : now ? "current" : "pending"}>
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
                  <span data-step-title>{t(`steps.${key}`)}</span>
                  <span className="sr-only">{done ? ` ${t("stepDone")}` : now ? ` ${t("stepCurrent")}` : ""}</span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <p className="sr-only" role="status" aria-atomic="true">
        {phase === "saved" ? caption : t("progress", { step: Math.min(current + 1, 3), caption })}
      </p>
    </header>
  )
}
