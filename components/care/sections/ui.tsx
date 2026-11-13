"use client"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ChevronRight, Info, Mic, PenLine, Stethoscope, Users, type LucideIcon } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import type { CareInstruction } from "@/lib/care/instructions"
import { ESPECIALIDADES, opcionesCatalogo } from "@/lib/care/catalogos"
import { SECCIONES, type Seccion, type Tono } from "@/lib/care/secciones"

// Piezas de las pantallas del cuidado rediseñadas en L7 (docs/ux/rework/mockups/16 a 18).

export function PageHead({ title, sub, back, actions }: { title: ReactNode; sub?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode }) {
  return (
    <div className="space-y-1">
      {back && (
        <Link href={back.href} className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className="cuidado-pagehead flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="cuidado-title text-[1.75rem] leading-tight lg:text-[2rem]">{title}</h1>
          {sub && <p className="text-care-muted">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}

/** Contenedor de pantalla: misma medida que el encabezado del marco. */
export function ScreenBody({ children, wide = false, id }: { children: ReactNode; wide?: boolean; id?: string }) {
  return (
    <div id={id} className={`mx-auto w-full ${wide ? "max-w-[1100px]" : "max-w-[960px]"} space-y-5 px-[18px] pb-6 pt-5 min-[680px]:px-6`}>
      {children}
    </div>
  )
}

// C1: `tono` cambia el color de la tarjeta (borde e ícono), p. ej. azul para lo de la familia en el inicio.
export function Card({ children, className = "", label, as: Tag = "section", tono }: { children: ReactNode; className?: string; label?: string; as?: "section" | "div" | "li" | "article"; tono?: Tono }) {
  return (
    <Tag className={`cuidado-card cuidado-card-sec p-5 ${className}`} aria-labelledby={label} data-tono={tono}>
      {children}
    </Tag>
  )
}

export function CardTitle({ id, children, icon: Icon, extra, level = 2 }: { id?: string; children: ReactNode; icon?: LucideIcon; extra?: ReactNode; level?: 2 | 3 }) {
  const H = level === 2 ? "h2" : "h3"
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <H id={id} className="flex items-center gap-2 text-[1.125rem]">
        {Icon && (
          <span className="cuidado-icon-sec" aria-hidden="true">
            <Icon className="h-5 w-5" />
          </span>
        )}
        {children}
      </H>
      {extra}
    </div>
  )
}

const TONES = {
  purple: "bg-care-purple-soft text-care-purple-ink",
  rose: "bg-care-rose-soft text-care-rose-ink",
  green: "bg-care-green-soft text-care-green-ink",
  amber: "bg-care-amber-soft text-care-amber-ink",
  teal: "bg-care-teal-soft text-care-teal-ink",
  neutral: "bg-care-bg2 text-care-ink",
  danger: "bg-care-danger-soft text-care-danger-ink",
} as const
export function Tag({ children, tone = "neutral", icon: Icon }: { children: ReactNode; tone?: keyof typeof TONES; icon?: LucideIcon }) {
  return (
    <span className={`cuidado-tag ${TONES[tone]}`}>
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {children}
    </span>
  )
}

/** Procedencia de una indicación (CU-02/CU-07): entrega profesional o carga familiar revisada. */
export function OriginTag({ record }: { record: CareInstruction }) {
  const t = useTranslations("careShell.ui")
  const c = record.current
  if (record.origin === "professional_delivery")
    return (
      <Tag tone="purple" icon={Stethoscope}>
        {c.content.professional ? t("fromDoctorNamed", { name: c.content.professional }) : t("fromDoctor")}
      </Tag>
    )
  return (
    <>
      <Tag icon={Users}>{t("addedBy", { name: c.reviewer.name.split(/\s+/)[0] })}</Tag>
      {c.content.professional && <Tag>{t("orderedBy", { name: c.content.professional })}</Tag>}
    </>
  )
}

export function Note({ children, icon: Icon = Info }: { children: ReactNode; icon?: LucideIcon }) {
  return (
    <p className="flex items-start gap-2 text-[0.9375rem] text-care-muted">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/** Interruptor Voz / Manual de los formularios del prototipo (contenido conservado): la voz usa el dictado del teclado del teléfono. */
export function ModeToggle({ onChange }: { onChange?: (voz: boolean) => void } = {}) {
  const t = useTranslations("careShell.ui")
  const [voz, setVozState] = useState(false)
  const setVoz = (v: boolean) => {
    setVozState(v)
    onChange?.(v)
  }
  const option = (on: boolean) => `flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[0.9375rem] ${on ? "bg-care-surface font-medium text-care-ink shadow-sm ring-1 ring-care-line-strong" : "text-care-muted"}`
  return (
    <div className="space-y-2">
      <div role="group" aria-label={t("howToAdd")} className="flex gap-1 rounded-2xl border border-care-line bg-care-bg2 p-1">
        <button type="button" aria-pressed={voz} className={option(voz)} onClick={() => setVoz(true)}>
          <Mic className="h-4 w-4" aria-hidden="true" />
          {t("voice")}
        </button>
        <button type="button" aria-pressed={!voz} className={option(!voz)} onClick={() => setVoz(false)}>
          <PenLine className="h-4 w-4" aria-hidden="true" />
          {t("manual")}
        </button>
      </div>
      {voz && <Note icon={Mic}>{t("voiceHint")}</Note>}
    </div>
  )
}

export function Dl({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[0.875rem] text-care-muted">{k}</dt>
          <dd className="font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function SectionLink({ href, icon: Icon, title, summary, seccion }: { href: string; icon: LucideIcon; title: string; summary: ReactNode; seccion?: Seccion }) {
  return (
    <Link href={href} className="cuidado-nav-item flex min-h-16 items-center gap-3 rounded-2xl px-3 py-2 hover:bg-care-bg2">
      <span className="cuidado-icon-sec h-11 w-11 rounded-2xl" data-tono={seccion ? SECCIONES[seccion] : undefined} aria-hidden="true">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-[0.9375rem] text-care-muted">{summary}</span>
      </span>
      <ChevronRight className="h-5 w-5 text-care-subtle" aria-hidden="true" />
    </Link>
  )
}

export const btnSm = "min-h-11 px-4 text-[0.9375rem]"

export function ErrorBox({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  const t = useTranslations("careShell.ui")
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-care-danger-ink/40 bg-care-danger-soft p-4 text-[0.9375rem]">
      <p className="min-w-0 flex-1">{children}</p>
      {onRetry && (
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={onRetry}>
          {t("retry")}
        </button>
      )}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-care-bg2 p-4 text-[0.9375rem] text-care-muted">{children}</p>
}

/** Fecha en día, mes y año (P5). Entrega «AAAA-MM-DD» o «» si está vacía; la validación es de quien la usa. */
export function DateParts({ id, legend, value, onChange, disabled, invalid, describedBy }: { id: string; legend: string; value: string | null; onChange: (iso: string) => void; disabled?: boolean; invalid?: boolean; describedBy?: string }) {
  const t = useTranslations("careShell.ui")
  const [a0, m0, d0] = (value ?? "").split("-")
  const [parts, setParts] = useState({ d: d0 ? String(Number(d0)) : "", m: m0 ? String(Number(m0)) : "", a: a0 ?? "" })
  const set = (k: "d" | "m" | "a", v: string) => {
    const next = { ...parts, [k]: v.replace(/\D/g, "") }
    setParts(next)
    onChange(next.d || next.m || next.a ? `${next.a}-${next.m.padStart(2, "0")}-${next.d.padStart(2, "0")}` : "")
  }
  const box = (k: "d" | "m" | "a", label: string, width: string, max: number) => (
    <label className="block">
      <span className="block text-[0.875rem] text-care-muted">{label}</span>
      <input id={k === "d" ? id : `${id}-${k === "m" ? "mes" : "anio"}`} className="cuidado-field num text-center" style={{ width }} inputMode="numeric" maxLength={max} value={parts[k]} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={(e) => set(k, e.target.value)} />
    </label>
  )
  return (
    <fieldset disabled={disabled}>
      <legend className="cuidado-label">{legend}</legend>
      <div className="flex flex-wrap items-end gap-2">
        {box("d", t("day"), "4rem", 2)}
        {box("m", t("month"), "4rem", 2)}
        {box("a", t("year"), "6rem", 4)}
      </div>
    </fieldset>
  )
}

/** Opciones a la vista (sin desplegable) para pocas opciones. */
export function Choices({ legend, name, options, value, onChange, hint, disabled, icons, allowNone = true }: { legend: string; name: string; options: readonly (readonly [string, string])[]; value: string | null; onChange: (v: string | null) => void; hint?: string; disabled?: boolean; icons?: Record<string, LucideIcon>; allowNone?: boolean }) {
  return (
    <fieldset disabled={disabled} aria-describedby={hint ? `${name}-ayuda` : undefined}>
      <legend className="cuidado-label">{legend}</legend>
      {hint && (
        <p id={`${name}-ayuda`} className="cuidado-hint mb-2">
          {hint}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {options.map(([key, label]) => {
          const on = value === key
          return (
            <button key={key} type="button" aria-pressed={on} onClick={() => onChange(on && allowNone ? null : key)} className={`cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}>
              {on ? <Check className="h-4 w-4" aria-hidden="true" /> : (() => { const Icon = icons?.[key]; return Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null })()}
              {label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

/** Especialidad para elegir de la lista (CU-11: «que pueda desglosar especialidades, no que las escriba»); «Otra» abre un texto. */
export function Especialidad({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const t = useTranslations("careShell.ui")
  const locale = useLocale()
  const [other, setOther] = useState(Boolean(value && !ESPECIALIDADES.includes(value)))
  // Se guarda el valor en español; en inglés se ordena por el texto, con las dos más comunes primero.
  const opciones = opcionesCatalogo(locale, "especialidades", ESPECIALIDADES, { alfabetico: true, fijas: 2 })
  return (
    <div>
      <label className="cuidado-label" htmlFor={`${id}-sel`}>
        {t("specialty")}
      </label>
      <select className="cuidado-field" id={`${id}-sel`} value={other ? "__otra__" : value} onChange={(e) => (e.target.value === "__otra__" ? (setOther(true), onChange("")) : (setOther(false), onChange(e.target.value)))}>
        <option value="">{t("noSpecialty")}</option>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
        <option value="__otra__">{t("otherSpecialtyOption")}</option>
      </select>
      {other && (
        <div className="mt-3">
          <label className="cuidado-label" htmlFor={id}>
            {t("otherSpecialty")}
          </label>
          <input className="cuidado-field" id={id} maxLength={120} value={value} onChange={(e) => onChange(e.target.value)} />
        </div>
      )}
    </div>
  )
}
