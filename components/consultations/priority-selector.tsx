"use client"

import { useId } from "react"
import { useTranslations } from "next-intl"
import { Check } from "lucide-react"
import { PRIORITY_LEVELS, priorityKey, priorityLabel, type PriorityLevel } from "@/lib/ui-priority"

/** Prioridad orientativa como seis opciones a la vista (rework L0): número + etiqueta en cada opción,
 *  y el color solo en la opción elegida. Reemplaza el desplegable «1 · Rojo · Inmediata». */
export function PrioritySelector({ value, onChange }: { value: PriorityLevel; onChange: (level: PriorityLevel) => void }) {
  const name = useId()
  const t = useTranslations("consultations.prioritySelector")
  const tv = useTranslations("voice")
  const options: PriorityLevel[] = [...PRIORITY_LEVELS, null]
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium">{t("legend")}</legend>
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6">
        {options.map((level) => {
          const key = priorityKey(level)
          const checked = value === level
          return (
            <label key={key} className="pri-option" data-level={key}>
              <input type="radio" name={name} className="absolute inset-0 m-0 size-full cursor-pointer opacity-0" value={key} checked={checked} onChange={() => onChange(level)} />
              <span className="pri-num" aria-hidden="true">{level ?? "–"}</span>
              <span className="min-w-0 flex-1">
                {level && <span className="sr-only">{level} · </span>}
                {priorityLabel(level, tv)}
              </span>
              {checked && <Check className="size-4 shrink-0" aria-hidden="true" />}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
