"use client"

import { useId, useState } from "react"
import { Check, ChevronDown, Clock3 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { cn } from "@/lib/utils"

type Option = { value: string; label: string }
const periods = ["Madrugada", "Mañana", "Tarde", "Noche"]
const periodOf = (time: string) => Math.floor(Number(time.slice(0, 2)) / 6)
const suggestions: Option[] = Array.from({ length: 96 }, (_, i) => {
  const time = `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`
  return { value: time, label: time }
})

function parseTime(text: string) {
  const match = text.trim().match(/^(\d{1,2})(?::(\d{2}))?$/)
  const compact = text.trim().match(/^(\d{1,2})(\d{2})$/)
  const parts = match ?? compact
  if (!parts || Number(parts[1]) > 23 || Number(parts[2] ?? 0) > 59) return ""
  return `${parts[1].padStart(2, "0")}:${parts[2] ?? "00"}`
}

/** Options keep their original values (including timezone-aware slot timestamps).
 * Without options, any exact minute is allowed; quarter-hours are just suggestions. */
export function TimePicker({ value, defaultValue = "", onChange, options, label, name, disabled = false, loading = false }: {
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  options?: Option[]
  label: string
  name?: string
  disabled?: boolean
  loading?: boolean
}) {
  const id = useId()
  const [internalValue, setInternalValue] = useState(defaultValue)
  const selected = value ?? internalValue
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [period, setPeriod] = useState(1)
  const rows = options ?? (selected && !suggestions.some(o => o.value === selected)
    ? [...suggestions, { value: selected, label: selected }].sort((a, b) => a.label.localeCompare(b.label))
    : suggestions)
  const selectedLabel = options ? options.find(o => o.value === selected)?.label : selected
  const exact = parseTime(query)
  const search = query.trim()
  const matching = rows.filter(o => search
    ? o.label === exact || o.label.startsWith(search) || o.label.replace(":", "").startsWith(search)
    : periodOf(o.label) === period)
  const custom = !options && exact && !matching.some(o => o.value === exact)
  const choose = (next: string) => {
    if (disabled || loading) return
    setInternalValue(next)
    onChange?.(next)
    setOpen(false)
  }
  return <>
    {name && <input type="hidden" name={name} value={selected} disabled={disabled} />}
    <Popover open={open && !disabled && !loading} onOpenChange={next => {
      setOpen(next)
      if (next) {
        setQuery("")
        setPeriod(selectedLabel ? periodOf(selectedLabel) : rows.some(o => periodOf(o.label) === 1) ? 1 : periodOf(rows[0]?.label ?? "09:00"))
      }
    }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" aria-label={label} disabled={disabled || loading}
          aria-describedby={`${id}-hint`} className="w-full justify-between gap-2 bg-white px-3 font-normal">
          <span className="flex items-center gap-2"><Clock3 className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
            <span className={cn("tabular-nums", !selectedLabel && "text-muted-foreground")}>{loading ? "Buscando horarios…" : selectedLabel || "Elegir horario"}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} align="start" className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl p-0 shadow-xl"
        onEscapeKeyDown={e => e.stopPropagation()}>
        <Command shouldFilter={false} defaultValue={selected} loop>
          <CommandInput aria-label="Buscar o escribir hora" placeholder="Escribí una hora: 09:30 o 930" value={query} onValueChange={setQuery} autoComplete="off" />
          <div className="flex gap-1 border-b bg-slate-50 p-2" role="group" aria-label="Momento del día">
            {periods.map((title, i) => <button key={title} type="button" aria-pressed={!search && period === i}
              disabled={!rows.some(o => periodOf(o.label) === i)}
              onClick={() => { setQuery(""); setPeriod(i) }}
              className={cn("min-h-11 flex-1 rounded-lg px-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-35", !search && period === i ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-indigo-50")}>
              {title}
            </button>)}
          </div>
          <CommandList label="Horarios" className="max-h-[min(264px,40dvh)] p-1">
            <CommandEmpty>{options ? "No hay horarios disponibles para esa hora." : "Escribí una hora entre 00:00 y 23:59."}</CommandEmpty>
            {custom && <CommandItem value={exact} onSelect={() => choose(exact)} className="min-h-11 rounded-lg px-3 font-medium">Usar {exact}</CommandItem>}
            {matching.map(o => <CommandItem key={o.value} value={o.value} onSelect={() => choose(o.value)}
              className="min-h-11 cursor-pointer justify-between rounded-lg px-3 tabular-nums data-[selected=true]:bg-indigo-50 data-[selected=true]:text-indigo-900">
              <span>{o.label}</span>{o.value === selected && <Check className="text-indigo-600" aria-label="Elegido" />}
            </CommandItem>)}
          </CommandList>
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">{options ? "Solo horarios disponibles · 24 horas" : "Elegí una sugerencia o escribí una hora exacta"}</p>
        </Command>
      </PopoverContent>
    </Popover>
    <span id={`${id}-hint`} className="sr-only">Formato de 24 horas. Elegí un horario o buscá por hora y minutos.</span>
  </>
}
