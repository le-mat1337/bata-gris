"use client"
import { useState, type ReactNode } from "react"
import { useLocale, useTranslations } from "next-intl"
import { cn } from "@/lib/utils"

const split = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? { day: String(+match[3]), month: String(+match[2]), year: match[1] } : { day: "", month: "", year: "" }
}
// Incompleta queda inválida a propósito: la validación pide completarla en lugar de inventar un día.
const join = ({ day, month, year }: { day: string; month: string; year: string }) =>
  day || month || year ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : ""
/** Fecha de calendario completa y válida (AAAA-MM-DD). */
export const isCompleteDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + "T12:00:00Z")
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Fecha en día, mes y año (rework L2): no depende del orden regional del selector de fecha del navegador.
 *  El primer campo usa `id`; los otros, `id-month` e `id-year`. El valor es AAAA-MM-DD o vacío. */
export function DayInput({
  id, value, onChange, disabled, invalid, describedBy, onBlur, after,
}: {
  id: string; value: string; onChange: (value: string) => void; disabled?: boolean; invalid?: boolean
  describedBy?: string; onBlur?: () => void; after?: ReactNode
}) {
  const t = useTranslations("common.ui.dayInput")
  // En inglés de EE. UU. el orden natural es mes, día, año; el primer campo sigue siendo el día por su id.
  const monthFirst = useLocale() === "en-US"
  const [state, setState] = useState(() => ({ parts: split(value), from: value }))
  const parts = state.from === value ? state.parts : split(value)
  const update = (key: keyof typeof parts, raw: string) => {
    const next = { ...parts, [key]: raw.replace(/\D/g, "").slice(0, key === "year" ? 4 : 2) }
    const joined = join(next)
    setState({ parts: next, from: joined })
    onChange(joined)
  }
  const part = (key: keyof typeof parts, label: string, width: string) => {
    const partId = key === "day" ? id : `${id}-${key}`
    return (
      <div className="space-y-1">
        <label htmlFor={partId} className="block text-meta text-ink-muted">{label}</label>
        <input
          id={partId}
          className={cn("field-input tabular-nums", width)}
          inputMode="numeric"
          autoComplete="off"
          value={parts[key]}
          disabled={disabled}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => update(key, e.target.value)}
          onBlur={(e) => {
            if (!e.currentTarget.parentElement?.parentElement?.contains(e.relatedTarget as Node)) onBlur?.()
          }}
        />
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-end gap-3">
      {monthFirst && part("month", t("month"), "w-16")}
      {part("day", t("day"), "w-16")}
      {!monthFirst && part("month", t("month"), "w-16")}
      {part("year", t("year"), "w-24")}
      {after}
    </div>
  )
}
