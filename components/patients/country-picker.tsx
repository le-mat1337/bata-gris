"use client"
import { useEffect, useState } from "react"
import { COUNTRIES, countryName, fold } from "@/lib/patients/countries"
import { Input } from "@/components/ui/input"
export function CountryPicker({
  id,
  value,
  onChange,
  multiple = false,
  invalid,
  onBlur,
  disabled,
}: {
  id: string
  value: string[]
  onChange: (value: string[]) => void
  multiple?: boolean
  invalid?: boolean
  onBlur?: () => void
  disabled?: boolean
}) {
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const choices = [...COUNTRIES]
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
        <div className="mb-1 flex flex-wrap gap-1">
          {value.map((code) => (
            <button
              type="button"
              key={code}
              disabled={disabled}
              className="rounded bg-primary/10 px-2 py-1 text-sm text-primary"
              aria-label={`Quitar ${countryName(code)}`}
              onClick={() => onChange(value.filter((v) => v !== code))}
            >
              {countryName(code)} ×
            </button>
          ))}
        </div>
      )}
      <Input
        id={id}
        className="pr-10 sm:h-9 sm:min-h-9"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          open && choices[active] ? `${id}-${choices[active].code}` : undefined
        }
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        disabled={disabled}
        value={open ? query : multiple ? "" : value.map(countryName).join("")}
        placeholder="Buscar país…"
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
          className="absolute right-1 top-0 flex size-10 items-center justify-center text-lg text-muted-foreground sm:size-9"
          aria-label="Quitar país seleccionado"
          onClick={() => onChange([])}
        >
          ×
        </button>
      )}
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border bg-white p-1 shadow-lg"
        >
          {choices.map((c, i) => (
            <li
              id={`${id}-${c.code}`}
              role="option"
              aria-selected={i === active}
              key={c.code}
              className={`cursor-pointer rounded px-3 py-2 text-sm ${i === active ? "bg-accent" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(c.code)}
            >
              {c.name}
              {!query && c.code === "AR" ? " · Frecuente" : ""}
            </li>
          ))}
          {!choices.length && <li className="p-2 text-sm">Sin coincidencias</li>}
        </ul>
      )}
    </div>
  )
}
