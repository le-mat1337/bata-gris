"use client"
import { useEffect, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { countryName, countryOptions, fold } from "@/lib/patients/countries"
export function CountryPicker({
  id,
  value,
  onChange,
  multiple = false,
  invalid,
  onBlur,
  disabled,
  describedBy,
}: {
  id: string
  value: string[]
  onChange: (value: string[]) => void
  multiple?: boolean
  invalid?: boolean
  onBlur?: () => void
  disabled?: boolean
  describedBy?: string
}) {
  const t = useTranslations("patients.countryPicker")
  const locale = useLocale()
  const name = (code: string) => countryName(code, locale)
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const choices = [...countryOptions(locale)]
    .sort((a, b) => (a.code === "AR" ? -1 : b.code === "AR" ? 1 : 0))
    .filter((c) => !value.includes(c.code) && fold(c.name + " " + c.code).includes(fold(query)))
  useEffect(() => {
    if (open)
      document
        .getElementById(`${id}-${choices[active]?.code}`)
        ?.scrollIntoView({ block: "nearest" })
  }, [active, open, id, choices])
  function choose(code: string) {
    onChange(multiple ? [...value, code] : [code])
    setQuery("")
    setOpen(false)
    setActive(0)
  }
  return (
    <div
      className="relative min-w-0"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false)
          setQuery("")
          onBlur?.()
        }
      }}
    >
      {multiple && value.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {value.map((code) => (
            <button
              type="button"
              key={code}
              disabled={disabled}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong bg-surface-muted px-3 text-body-sm font-semibold hover:bg-brand-soft"
              aria-label={t("remove", { country: name(code) })}
              onClick={() => onChange(value.filter((v) => v !== code))}
            >
              {name(code)}
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
      <input
        id={id}
        className="field-input pr-11"
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          open && choices[active] ? `${id}-${choices[active].code}` : undefined
        }
        aria-invalid={invalid}
        aria-describedby={[invalid && `${id}-error`, describedBy].filter(Boolean).join(" ") || undefined}
        disabled={disabled}
        value={open ? query : multiple ? "" : value.map(name).join("")}
        placeholder={multiple && value.length ? t("addAnother") : t("search")}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            setOpen(true)
            setActive((i) =>
              Math.max(0, Math.min(choices.length - 1, i + (e.key === "ArrowDown" ? 1 : -1))),
            )
          }
          if (e.key === "Enter" && open) {
            e.preventDefault()
            if (choices[active]) choose(choices[active].code)
          }
          if (e.key === "Escape" && open) {
            e.preventDefault()
            e.stopPropagation()
            setOpen(false)
          }
        }}
      />
      {!multiple && value.length > 0 && (
        <button
          type="button"
          disabled={disabled}
          className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-control text-lg text-ink-muted hover:bg-surface-muted"
          aria-label={t("removeSelected")}
          onClick={() => onChange([])}
        >
          ×
        </button>
      )}
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-control border border-line bg-surface p-1 shadow-overlay"
        >
          {choices.map((c, i) => (
            <li
              id={`${id}-${c.code}`}
              role="option"
              aria-selected={i === active}
              key={c.code}
              className={`flex min-h-11 cursor-pointer items-center rounded-control px-3 text-body-sm ${i === active ? "bg-brand-soft text-brand-ink" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(c.code)}
            >
              {c.name}
              {!query && c.code === "AR" ? ` · ${t("frequent")}` : ""}
            </li>
          ))}
          {!choices.length && <li className="px-3 py-2 text-body-sm text-ink-muted">{t("noMatch")}</li>}
        </ul>
      )}
    </div>
  )
}
