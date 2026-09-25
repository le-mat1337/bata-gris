"use client"
import { useState } from "react"
import { Check, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandItem,
} from "@/components/ui/command"
import {
  SPECIALTIES,
  canonicalSpecialty,
  normalizeSpecialty,
  specialtyLabel,
} from "@/lib/consultations/specialties"
export function SpecialtyCombobox({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const canonical = canonicalSpecialty(value)
  function select(next: string) {
    onChange(next)
    setOpen(false)
  }
  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id="ic-specialty"
            variant="outline"
            role="combobox"
            aria-label="Especialidad / destino (opcional)"
            aria-expanded={open}
            disabled={disabled}
            className="h-auto min-h-11 w-full justify-between whitespace-normal text-left"
          >
            {specialtyLabel(value)}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(90vw,420px)] p-0">
          <Command
            filter={(v, search) =>
              normalizeSpecialty(v).includes(normalizeSpecialty(search)) ? 1 : 0
            }
          >
            <CommandInput placeholder="Buscar especialidad…" aria-label="Buscar especialidad" />
            <CommandList>
              <CommandEmpty>No hay coincidencias.</CommandEmpty>
              <CommandItem value="Sin especificar" onSelect={() => select("")} className="min-h-11">
                Sin especificar
              </CommandItem>
              {SPECIALTIES.map((s) => (
                <CommandItem key={s} value={s} onSelect={() => select(s)} className="min-h-11">
                  {canonical === s && <Check aria-hidden="true" />}
                  {s}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value && !canonical && (
        <p className="text-xs text-muted-foreground">
          Se conservará el texto original si no elegís otra especialidad.
        </p>
      )}
    </div>
  )
}
