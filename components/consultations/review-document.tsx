"use client"
import { useEffect, useState, type ReactNode } from "react"
import { useTranslations } from "next-intl"
import { Pencil } from "lucide-react"
import { StatusTag } from "@/components/ui/status-tag"
import type { ConsultationDocument } from "@/lib/voice/contracts"
import { cn } from "@/lib/utils"

export type SectionKey = "relato" | "diagnosticos" | "indicaciones" | "seguimiento" | "prioridad"
export type SectionMark = "ai" | "edited" | null
const FIELDS: Record<SectionKey, (keyof ConsultationDocument)[]> = {
  relato: ["reason", "summary", "findings"],
  diagnosticos: ["diagnoses"],
  indicaciones: ["recommendations", "doctorTreatment", "medicationOptions"],
  seguimiento: ["alarms", "followUp"],
  prioridad: ["triage"],
}
// Orden del índice; el rótulo corto sale de consultations.review.index.<sección> (ADR-042).
export const REVIEW_SECTIONS: SectionKey[] = ["relato", "diagnosticos", "indicaciones", "seguimiento", "prioridad"]

/** «Propuesta de IA» o «Editado» por sección, comparando con lo que propuso la IA (no se guarda nada nuevo). */
export function sectionMarks(document: ConsultationDocument, proposal: ConsultationDocument | null) {
  const marks = {} as Record<SectionKey, SectionMark>
  for (const key of REVIEW_SECTIONS)
    marks[key] = !proposal
      ? null
      : FIELDS[key].every((field) => JSON.stringify(document[field]) === JSON.stringify(proposal[field]))
        ? "ai"
        : "edited"
  return marks
}

export function AiMark({ mark }: { mark: SectionMark }) {
  const t = useTranslations("consultations.review")
  if (!mark) return null
  return mark === "ai" ? (
    <StatusTag tone="brand" dashed icon={<span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />}>
      {t("aiProposal")}
    </StatusTag>
  ) : (
    <StatusTag tone="neutral" icon={<Pencil aria-hidden="true" />}>
      {t("edited")}
    </StatusTag>
  )
}

/** Índice fijo de secciones del documento (mockup 09b); marca la sección visible. */
export function ReviewIndex({ marks, page = false }: { marks?: Record<SectionKey, SectionMark>; page?: boolean }) {
  const t = useTranslations("consultations.review")
  const [active, setActive] = useState<SectionKey>("relato")
  useEffect(() => {
    const update = () => {
      let current: SectionKey = "relato"
      for (const key of REVIEW_SECTIONS) {
        const element = document.getElementById(`sec-${key}`)
        if (element && element.getBoundingClientRect().top <= 140) current = key
      }
      setActive(current)
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    return () => window.removeEventListener("scroll", update)
  }, [])
  const showLegend = !!marks && Object.values(marks).some(Boolean)
  return (
    <nav
      aria-label={t("navLabel")}
      className={cn(
        "sticky z-20 -mx-1 flex items-center gap-1 overflow-x-auto border-b border-line bg-background/95 px-1 py-1 backdrop-blur",
        // En la consulta queda bajo la barra de contexto móvil; en otras páginas, bajo el encabezado fijo del shell.
        page ? "top-16" : "top-[calc(3.5rem+env(safe-area-inset-top))] lg:top-0",
      )}
    >
      {REVIEW_SECTIONS.map((key) => {
        const mark = marks?.[key]
        return (
          <a
            key={key}
            href={`#sec-${key}`}
            aria-current={active === key ? "location" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control px-3 text-body-sm font-semibold",
              active === key ? "bg-brand-soft text-brand-ink" : "text-ink-muted hover:bg-surface-muted",
            )}
            onClick={(event) => {
              event.preventDefault()
              document.getElementById(`sec-${key}`)?.scrollIntoView({ block: "start" })
              setActive(key)
            }}
          >
            {mark === "ai" && <span aria-hidden="true" className="size-2 rounded-full border border-dashed border-brand" />}
            {mark === "edited" && <span aria-hidden="true" className="size-2 rounded-full bg-ink-muted" />}
            {t(`index.${key}`)}
            {mark && <span className="sr-only">{` ${mark === "ai" ? t("srAiProposal") : t("srEdited")}`}</span>}
          </a>
        )
      })}
      {showLegend && (
        <p className="ml-auto hidden shrink-0 items-center gap-3 pl-2 text-meta text-ink-muted xl:flex" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full border border-dashed border-brand" />
            {t("aiProposal")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-ink-muted" />
            {t("edited")}
          </span>
        </p>
      )}
    </nav>
  )
}

export function ReviewSection({
  id,
  title,
  mark = null,
  extra,
  children,
  label,
}: {
  id: SectionKey | "limitaciones"
  title: string
  mark?: SectionMark
  extra?: ReactNode
  children: ReactNode
  label?: string
}) {
  return (
    <section
      id={`sec-${id}`}
      aria-labelledby={`sec-${id}-titulo`}
      aria-label={label}
      className="scroll-mt-32 space-y-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6 lg:scroll-mt-16"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`sec-${id}-titulo`} className="text-section">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <AiMark mark={mark} />
          {extra}
        </div>
      </div>
      {children}
    </section>
  )
}

export function ReadField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-body-sm font-semibold text-ink-muted">{label}</p>
      <div className="whitespace-pre-wrap break-words text-body">{children}</div>
    </div>
  )
}
