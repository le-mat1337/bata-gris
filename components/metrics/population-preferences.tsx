"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Check } from "lucide-react"
import type { MetricBlock } from "@/lib/metrics/clinical"
import { POPULATION_KEYS } from "@/lib/clinical/contracts"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"

const GROUPS: ["indicators" | "patientProfile", MetricBlock[]][] = [
  ["indicators", ["cohorte", "triage", "diagnosticos", "seguimientos", "derivaciones", "visitas"]],
  ["patientProfile", ["edad", "cobertura", "genero"]],
]
const RECOMMENDED = POPULATION_KEYS.filter((k) => !["genero", "visitas"].includes(k))

/** «Personalizar» (rework L4): panel lateral con los bloques agrupados. Es una preferencia visual, no clínica. */
export function PopulationPreferences({ initial, open, onOpenChange }: { initial: string[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("metrics")
  const [enabled, setEnabled] = useState(initial),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    router = useRouter()
  async function save(values: string[]) {
    setBusy(true)
    try {
      const r = await fetch("/api/metrics/population-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: values }),
      })
      if (!r.ok) throw Error()
      setEnabled(values)
      setError("")
      onOpenChange(false)
      router.refresh()
    } catch {
      setError(t("preferences.saveError"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next)
      }}
    >
      <SheetContent side="right" overlayClassName="bg-[#1e293b66]" className="flex w-full flex-col gap-0 border-line bg-surface p-0 sm:max-w-[440px]">
        <div className="shrink-0 border-b border-line px-5 py-4 pr-14">
          <SheetTitle className="text-section">{t("preferences.title")}</SheetTitle>
          <SheetDescription className="text-body-sm text-ink-muted">{t("preferences.description")}</SheetDescription>
        </div>
        <fieldset disabled={busy} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <legend className="sr-only">{t("preferences.legend")}</legend>
          {GROUPS.map(([group, keys]) => (
            <fieldset key={group} className="space-y-1">
              <legend className="mb-1 text-block">{t(`preferences.${group}`)}</legend>
              {keys.map((k) => (
                <label key={k} className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-[var(--brand)]"
                    checked={enabled.includes(k)}
                    onChange={(e) => setEnabled(e.target.checked ? [...enabled, k] : enabled.filter((x) => x !== k))}
                  />
                  <span className="text-body-sm font-semibold">{t(`blocks.${k}`)}</span>
                </label>
              ))}
            </fieldset>
          ))}
          {error && (
            <p role="alert" className="text-body-sm text-danger-ink">
              {error}
            </p>
          )}
        </fieldset>
        <div className="flex shrink-0 flex-wrap gap-2 border-t border-line px-5 py-4">
          <Button disabled={busy} onClick={() => save(enabled)}>
            <Check aria-hidden="true" />
            {t("preferences.save")}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => save([...RECOMMENDED])}>
            {t("preferences.recommended")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
