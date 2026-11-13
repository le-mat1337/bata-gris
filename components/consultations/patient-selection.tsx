"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { PatientDialog, deviceDay } from "@/components/patients/patient-form"
import { QuickStart } from "./quick-start"
import { PatientAvatar } from "@/components/patients/patient-avatar"
import { usePatientText } from "@/components/patients/use-patient-text"
import type { ExtendedPatient } from "@/lib/patients/presentation"
import { patientAge } from "@/lib/patients/directory"
import { patientDocument } from "@/lib/ui-patient"
import { dayText } from "@/lib/consultations/format"
import { useFormat } from "@/lib/i18n/use-format"
import { cn } from "@/lib/utils"
import { useWorkProtection } from "./work-protection"
import { CheckCircle2, Play, Plus, Search } from "lucide-react"

export type PatientIdentity = ExtendedPatient & {
  id: string
  full_name: string | null
  dni: string | null
  birth_date: string | null
  created_at: string
}

export function PatientSelection({
  onClose,
  onStarted,
  returnFocus,
  onSelected,
}: {
  onClose?: () => void
  onStarted?: (id: string) => void
  returnFocus?: () => void
  onSelected?: (patient: PatientIdentity) => void
}) {
  const t = useTranslations("consultations.selection")
  const tc = useTranslations("common.ui")
  const { locale } = useFormat()
  const text = usePatientText()
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<PatientIdentity[]>([])
  const [selected, setSelected] = useState<PatientIdentity | null>(null)
  const [adding, setAdding] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState("")
  const [searchError, setSearchError] = useState("")
  const [retry, setRetry] = useState(0)
  const lock = useRef(false)
  // This identifier contains no patient data. Reusing it reconciles a lost response.
  const operation = useRef<string | null>(null)
  const search = useRef<HTMLInputElement>(null)
  useWorkProtection(busy || uncertain)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoading(true)
      setSearchError("")
      try {
        const r = await fetch("/api/patients/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        })
        const data = await r.json()
        if (!r.ok) throw Error()
        if (!controller.signal.aborted) setRows(data.patients)
      } catch {
        if (!controller.signal.aborted) setSearchError(t("searchError"))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, retry, t])
  async function start(chosen: PatientIdentity | null = selected) {
    if (lock.current || !chosen) return
    if (onSelected && chosen) {
      onSelected(chosen)
      return
    }
    setSelected(chosen)
    lock.current = true
    setBusy(true)
    setError("")
    operation.current ??= crypto.randomUUID()
    try {
      const r = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationId: operation.current,
          patientId: chosen!.id,
        }),
        signal: AbortSignal.timeout(20000),
      })
      const d = await r.json()
      if (!r.ok || !d.consultationId) throw Error(d.error ?? t("startUnverified"))
      setUncertain(false)
      if (onStarted) onStarted(d.consultationId)
      else router.replace(`/consultations/${d.consultationId}`)
    } catch (e) {
      setUncertain(true)
      setError(e instanceof Error ? e.message : t("startUnverifiedShort"))
      lock.current = false
      setBusy(false)
    }
  }
  if (adding)
    return (
      <QuickStart
        onClose={() => setAdding(false)}
        onStarted={(id) => {
          if (onStarted) onStarted(id)
          else router.replace(`/consultations/${id}`)
        }}
      />
    )
  const today = deviceDay()
  const describe = (p: PatientIdentity) =>
    [
      patientDocument(p, text),
      p.birth_date ? patientAge({ birth_date: p.birth_date, age: null }, today, text.t) : null,
      p.birth_date ? t("born", { date: dayText(locale, p.birth_date) }) : t("birthMissing"),
    ]
      .filter(Boolean)
      .join(" · ")
  const firstName = selected?.full_name?.trim().split(/\s+/)[0]
  return (
    <PatientDialog
      busy={busy || uncertain}
      title={onSelected ? t("titleAssociate") : t("title")}
      description={onSelected ? t("descriptionAssociate") : t("description")}
      onRequestClose={() => {
        if (busy || uncertain) return
        if (onClose) onClose()
        else router.push("/consultations")
      }}
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        search.current?.focus()
      }}
      onCloseAutoFocus={(event) => {
        if (returnFocus) {
          event.preventDefault()
          returnFocus()
        }
      }}
      footer={
        onSelected ? null : (
          <>
            <Button
              variant="outline"
              disabled={busy || uncertain}
              onClick={() => {
                if (onClose) onClose()
                else router.push("/consultations")
              }}
            >
              {tc("cancel")}
            </Button>
            <Button disabled={busy || !selected} onClick={() => void start()}>
              <Play aria-hidden="true" />
              {busy
                ? t("starting")
                : uncertain
                  ? t("checkAndContinue")
                  : firstName
                    ? t("startWith", { name: firstName })
                    : t("start")}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1 basis-56">
            <Search aria-hidden="true" className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              ref={search}
              className="field-input pl-11"
              aria-label={t("searchLabel")}
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
              value={query}
              disabled={busy || uncertain}
              onChange={(e) => {
                setQuery(e.target.value)
                setLoading(true)
              }}
            />
          </div>
          <Button variant="outline" disabled={busy || uncertain || !!onSelected} onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            {t("newPatient")}
          </Button>
        </div>
        <div role="group" aria-label={t("resultsLabel")} aria-busy={loading} className="space-y-1">
          {loading ? (
            <p role="status" className="px-1 text-body-sm text-ink-muted">
              {t("searching")}
            </p>
          ) : searchError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-control border border-danger-border bg-danger-soft px-4 py-3 text-body-sm text-danger-ink">
              <p className="min-w-0 flex-1 font-medium">{searchError}</p>
              <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
                {t("retrySearch")}
              </Button>
            </div>
          ) : !rows.length ? (
            <p className="px-1 text-body-sm text-ink-muted">{t("noResults")}</p>
          ) : (
            <>
              <p className="px-1 text-meta text-ink-muted" role="status">
                {query.trim() ? t("found", { count: rows.length }) : t("recent")}
              </p>
              <ul className="space-y-1">
                {rows.map((p) => {
                  const chosen = selected?.id === p.id
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        aria-pressed={chosen}
                        disabled={busy || uncertain}
                        onClick={() => {
                          setError("")
                          if (onSelected) void start(p)
                          else setSelected(p)
                        }}
                        className={cn(
                          "flex min-h-16 w-full items-center gap-3 rounded-control px-3 py-2 text-left",
                          chosen ? "bg-brand-soft ring-2 ring-inset ring-brand" : "hover:bg-surface-muted",
                        )}
                      >
                        <PatientAvatar name={p.full_name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-body font-semibold">
                            {onSelected
                              ? t("associateTo", { name: p.full_name || t("nameMissing") })
                              : p.full_name || t("nameMissing")}
                          </span>
                          <span className="block text-body-sm tabular-nums text-ink-muted">{describe(p)}</span>
                        </span>
                        {chosen && <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-brand-ink" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
        {selected && !onSelected && (
          <div role="status" className="rounded-control border border-brand-border bg-brand-soft p-3">
            <p className="text-body-sm">{t("startingWith")}</p>
            <p className="break-words text-body font-semibold tabular-nums">
              {selected.full_name || t("nameMissing")} · {describe(selected)}
            </p>
            {uncertain && <p className="mt-1 text-body-sm text-ink-muted">{t("verifyPatient")}</p>}
          </div>
        )}
        {error && (
          <p role="alert" className="text-body-sm font-medium text-danger-ink">
            {error}
            {uncertain && ` ${t("uncertainHint")}`}
          </p>
        )}
      </div>
    </PatientDialog>
  )
}
