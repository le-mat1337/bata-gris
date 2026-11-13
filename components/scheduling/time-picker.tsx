"use client"

import { useId, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Check, ChevronDown, Clock3 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { cn } from "@/lib/utils"
import { clockLabel } from "./schedule-utils"

type Option = { value: string; label: string }
// Madrugada, mañana, tarde y noche: tramos de 6 h (schedule.timePicker.periods).
const PERIODS = ["night", "morning", "afternoon", "evening"] as const
const periodOf = (time: string) => Math.floor(Number(time.slice(0, 2)) / 6)
const suggestions: Option[] = Array.from({ length: 96 }, (_, i) => {
  const time = `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`
  return { value: time, label: time }
})

/** «930», «9:30», «09:30» y, para quien usa 12 h, «9:30 pm» o «930p» → «HH:MM» de 24 h. */
function parseTime(text: string) {
  const trimmed = text.trim().toLowerCase()
  const meridiem = /^(.*?)\s*([ap])\.?\s*m?\.?$/.exec(trimmed)
  const body = meridiem ? meridiem[1] : trimmed
  const match = body.match(/^(\d{1,2})(?::(\d{2}))?$/)
  const compact = body.match(/^(\d{1,2})(\d{2})$/)
  const parts = match ?? compact
  if (!parts) return ""
  let hours = Number(parts[1])
  const minutes = parts[2] ?? "00"
  if (meridiem) {
    if (hours < 1 || hours > 12) return ""
    hours = (hours % 12) + (meridiem[2] === "p" ? 12 : 0)
  }
  if (hours > 23 || Number(minutes) > 59) return ""
  return `${String(hours).padStart(2, "0")}:${minutes}`
}

/** Options keep their original values (including timezone-aware slot timestamps).
 * Without options, any exact minute is allowed; quarter-hours are just suggestions.
 * Values are always 24 h «HH:MM»; labels follow the screen language (12 h in en-US). */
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
  const t = useTranslations("schedule.timePicker")
  const locale = useLocale()
  const id = useId()
  const [internalValue, setInternalValue] = useState(defaultValue)
  const selected = value ?? internalValue
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [period, setPeriod] = useState(1)
  const rows = options ?? (selected && !suggestions.some(o => o.value === selected)
    ? [...suggestions, { value: selected, label: selected }].sort((a, b) => a.label.localeCompare(b.label))
    : suggestions)
  // `label` de cada fila es «HH:MM»: sirve para buscar y agrupar; en pantalla va `shown`.
  const shown = (o: Option) => clockLabel(o.label, locale)
  const selectedLabel = options ? options.find(o => o.value === selected)?.label : selected
  const exact = parseTime(query)
  const search = query.trim()
  const lower = search.toLowerCase()
  const matching = rows.filter(o => search
    ? o.label === exact || o.label.startsWith(search) || o.label.replace(":", "").startsWith(search) || shown(o).toLowerCase().startsWith(lower)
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
          aria-describedby={`${id}-hint`} className="w-full justify-between gap-2 bg-surface px-3 font-normal">
          <span className="flex items-center gap-2"><Clock3 className="h-4 w-4 shrink-0 text-brand-ink" aria-hidden="true" />
            <span className={cn("tabular-nums", !selectedLabel && "text-muted-foreground")}>{loading ? t("loading") : selectedLabel ? clockLabel(selectedLabel, locale) : t("choose")}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} align="start" className="w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl p-0 shadow-xl"
        onEscapeKeyDown={e => e.stopPropagation()}>
        <Command shouldFilter={false} defaultValue={selected} loop>
          <CommandInput aria-label={t("searchLabel")} placeholder={t("placeholder")} value={query} onValueChange={setQuery} autoComplete="off" />
          <div className="flex gap-1 border-b bg-surface-muted p-2" role="group" aria-label={t("periodsLabel")}>
            {PERIODS.map((key, i) => <button key={key} type="button" aria-pressed={!search && period === i}
              disabled={!rows.some(o => periodOf(o.label) === i)}
              onClick={() => { setQuery(""); setPeriod(i) }}
              className={cn("min-h-11 flex-1 rounded-lg px-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-35", !search && period === i ? "bg-brand text-white shadow-sm" : "text-ink-muted hover:bg-brand-soft")}>
              {t(`periods.${key}`)}
            </button>)}
          </div>
          <CommandList label={t("listLabel")} className="max-h-[min(264px,40dvh)] p-1">
            <CommandEmpty>{options ? t("noOptions") : t("invalid")}</CommandEmpty>
            {custom && <CommandItem value={exact} onSelect={() => choose(exact)} className="min-h-11 rounded-lg px-3 font-medium">{t("use", { time: clockLabel(exact, locale) })}</CommandItem>}
            {matching.map(o => <CommandItem key={o.value} value={o.value} onSelect={() => choose(o.value)}
              className="min-h-11 cursor-pointer justify-between rounded-lg px-3 tabular-nums data-[selected=true]:bg-brand-soft data-[selected=true]:text-brand-ink">
              <span>{shown(o)}</span>{o.value === selected && <Check className="text-brand-ink" aria-label={t("selected")} />}
            </CommandItem>)}
          </CommandList>
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">{options ? t("onlyAvailable") : t("footer")}</p>
        </Command>
      </PopoverContent>
    </Popover>
    <span id={`${id}-hint`} className="sr-only">{t("hint")}</span>
  </>
}
