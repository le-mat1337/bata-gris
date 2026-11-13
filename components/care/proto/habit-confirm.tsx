"use client"
import { useEffect, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { legacySpanish, type CareInstruction, type InstructionsT } from "@/lib/care/instructions"
import { occasionLabel } from "@/lib/care/follow-up"
import { formatDay } from "@/lib/i18n/format"
import { useToast } from "./shell"
import { DEFAULT_FOLLOW_ZONE, type FollowState, type PreviewOccasion } from "./use-follow"

// CU-03: crear una organización compartida requiere una confirmación explícita con la zona y las
// próximas ocasiones. Declarar una ocasión se confirma en sections/today.tsx.

// Zonas ofrecidas (identificador IANA → clave de careInstructions.zones). UTC no se traduce.
export const ZONES = [
  ["America/Argentina/Tucuman", "tucuman"],
  ["America/Mexico_City", "mexicoCity"],
  ["Europe/Madrid", "madrid"],
  ["UTC", null],
] as const

/** Zona legible: la de la lista, o «País · Ciudad» a partir del identificador IANA. `t` es opcional solo
 *  mientras reminder-opening y reminders-panel no lo pasen. */
export function zoneLabel(zone: string, t: InstructionsT = legacySpanish) {
  const known = ZONES.find(([value]) => value === zone)
  if (known) return known[1] ? t(`zones.${known[1]}`) : known[0]
  const parts = zone.split("/").slice(1).map((p) => p.replace(/_/g, " "))
  return parts.length ? parts.join(" · ") : zone
}

export function ChecklistConfirm({ record, follow, onDone, onCancel }: { record: CareInstruction; follow: FollowState; onDone: () => void; onCancel: () => void }) {
  const t = useTranslations("careFollowUp.checklist")
  const ti = useTranslations("careInstructions")
  const locale = useLocale()
  const toast = useToast()
  const [zone, setZone] = useState(DEFAULT_FOLLOW_ZONE)
  const [preview, setPreview] = useState<PreviewOccasion[] | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const { previewDaily } = follow
  useEffect(() => {
    let current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the preview belongs to the zone shown.
    setPreview(null)
    setError("")
    previewDaily(record, zone)
      .then((o) => current && setPreview(o))
      .catch((e) => current && setError((e as Error).message))
    return () => {
      current = false
    }
    // Same instruction version and zone: polling reloads must not restart the preview.
  }, [record.id, record.current.version, zone, previewDaily]) // eslint-disable-line react-hooks/exhaustive-deps
  async function confirm() {
    setBusy(true)
    try {
      await follow.activateDaily(record, zone)
      toast(t("done"))
      await follow.reload()
      onDone()
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div role="group" aria-label={t("label")} className="space-y-4 rounded-2xl bg-care-purple-soft p-4">
      <p className="text-[0.9375rem]">{t("intro")}</p>
      <div>
        <label className="cuidado-label" htmlFor={`zona-${record.id}`}>
          {t("zone")}
        </label>
        <select id={`zona-${record.id}`} className="cuidado-field" value={zone} disabled={busy} onChange={(e) => setZone(e.target.value)} aria-describedby={`zona-${record.id}-ayuda`}>
          {ZONES.map(([v]) => (
            <option key={v} value={v}>
              {zoneLabel(v, ti)}
            </option>
          ))}
        </select>
        <p id={`zona-${record.id}-ayuda`} className="cuidado-hint mt-1.5">
          {t("zoneHelp")}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-care-danger-ink">
          {error}
        </p>
      )}
      {!preview && !error && (
        <p role="status" className="text-care-muted">
          {t("preparing")}
        </p>
      )}
      {preview && (
        <div>
          <p className="font-medium">{t("upcoming")}</p>
          <ul className="mt-1 divide-y divide-care-line" aria-label={t("upcoming")}>
            {preview.slice(0, 7).map((o, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{formatDay(locale, o.date)}</span>
                <span className="text-care-muted">
                  {occasionLabel(o.label, ti)}
                  {o.anomaly ? ` · ${t("anomaly")}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="cuidado-btn min-h-11 px-4 text-[0.9375rem]" disabled={busy || !preview} onClick={() => void confirm()}>
          {busy ? t("saving") : t("confirm")}
        </button>
        <button type="button" className="cuidado-btn-outline min-h-11 px-4 text-[0.9375rem]" disabled={busy} onClick={onCancel}>
          {t("cancel")}
        </button>
      </div>
    </div>
  )
}
