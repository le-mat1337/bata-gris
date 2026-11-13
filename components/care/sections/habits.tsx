"use client"
import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { Bell, Check, History, List, Users } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { deliveryLabel } from "@/lib/care/deliveries"
import { CareFollowUp } from "../follow-up-panel"
import { CareAssistanceProvider, CareAssistanceSettings } from "../assistance-provider"
import { useInstructions } from "../proto/use-instructions"
import { useFollow, type Habit } from "../proto/use-follow"
import { firstName } from "../proto/people"
import { ChecklistConfirm, zoneLabel } from "../proto/habit-confirm"
import { Card, Empty, ErrorBox, Note, OriginTag, PageHead, ScreenBody, btnSm } from "./ui"
import { circleBase } from "./hub"
import { habitName, OccasionRow, weekOf } from "./today"
import { formatDateTime, weekdayNames } from "@/lib/i18n/format"
import type { AppLocale } from "@/lib/i18n/config"

// Hábitos (mockup 18): lo de hoy con confirmación, «N de M ocasiones con registro» y la semana día por
// día con texto. Sin rachas, porcentajes ni barras (C-08); «sin registro» no es «no realizada» (C-09).

const NOT_DAILY = new Set(["alarms", "followUp"])
const longDay = (locale: AppLocale, d: string) => formatDateTime(locale, new Date(d + "T12:00:00"), { day: "numeric", month: "long" })
const dayName = (locale: AppLocale, d: string) => formatDateTime(locale, new Date(d + "T12:00:00"), { weekday: "long", day: "numeric" })

function WeekStrip({ habit }: { habit: Habit }) {
  const t = useTranslations("careFollowUp.habits")
  const locale = useLocale()
  const DAY = weekdayNames(locale, "narrow")
  const w = weekOf(habit)
  return (
    <ul className="grid grid-cols-7 gap-1" aria-label={t("weekLabel")}>
      {w.days.map((d) => {
        const full = d.total > 0 && d.done === d.total,
          some = d.done > 0 && !full
        const text = d.total === 0 ? t("dayNone") : full ? t("dayLogged") : some ? t("daySome", { done: d.done, total: d.total }) : t("dayNotLogged")
        return (
          <li key={d.day} className="flex flex-col items-center gap-1">
            <span className={`text-[0.8125rem] ${d.today ? "font-medium text-care-ink" : "text-care-muted"}`} aria-hidden="true">
              {DAY[new Date(d.day + "T12:00:00").getDay()]}
            </span>
            <span className={`grid h-9 w-9 place-items-center rounded-full text-[0.8125rem] ${full ? "bg-care-green-soft text-care-green-ink" : d.total === 0 ? "text-care-subtle" : "bg-care-bg2 text-care-muted"} ${d.today ? "ring-2 ring-care-line-strong" : ""}`} aria-hidden="true">
              {full ? <Check className="h-4 w-4" /> : d.total === 0 ? "·" : some ? `${d.done}/${d.total}` : "—"}
            </span>
            <span className="sr-only">{t("daySr", { today: d.today ? "yes" : "no", day: dayName(locale, d.day), status: text })}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function HabitsScreen({ patient, enabled, onDenied }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
  const t = useTranslations("careFollowUp.habits")
  const ti = useTranslations("careInstructions")
  const td = useTranslations("careDeliveries")
  const locale = useLocale()
  const params = useSearchParams()
  const instructions = useInstructions(patient, enabled, onDenied)
  const follow = useFollow(patient, enabled, onDenied)
  const [organize, setOrganize] = useState(false)
  const [chosen, setChosen] = useState<string | null>(null)
  const base = circleBase(patient)
  const habits = follow.habits ?? []
  const candidates = (instructions.records ?? []).filter(
    (r) => r.current.content.kind === "general" && r.current.state === "active" && (!r.current.professionalSource || !NOT_DAILY.has(r.current.professionalSource.field)) && !follow.schedules.some((s) => s.instructionId === r.id && !s.closedAt),
  )
  const label = (id: string) => {
    const r = instructions.records?.find((x) => x.id === id)
    return r ? (r.current.professionalSource ? (r.current.content.receivedText ?? deliveryLabel(td, r.current.professionalSource.field)) : (r.current.content.receivedText ?? "")) : ""
  }
  const chosenRecord = instructions.records?.find((r) => r.id === chosen)
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody>
        <PageHead
          title={t("title")}
          sub={patient.name}
          actions={
            <>
              <Link href={`${base}/avisos`} className="cuidado-btn-outline">
                <Bell className="h-5 w-5" aria-hidden="true" />
                {t("notifications")}
              </Link>
              <button type="button" className="cuidado-btn-outline" disabled={!enabled} aria-expanded={organize} onClick={() => setOrganize((v) => !v)}>
                <List className="h-5 w-5" aria-hidden="true" />
                {t("organizeAnother")}
              </button>
            </>
          }
        />
        <Note>{t("countNote")}</Note>
        {organize && (
          <Card label="organizar" /* i18n-ignore: id de aria-labelledby */>
            <h2 id="organizar" className="text-[1.0625rem] font-medium">
              {t("organizeTitle")}
            </h2>
            {!chosenRecord ? (
              candidates.length ? (
                <ul className="mt-2 divide-y divide-care-line">
                  {candidates.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span className="care-literal min-w-0 flex-1">{label(r.id)}</span>
                      <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setChosen(r.id)}>
                        {t("organize")}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-care-muted">{t("allOrganized")}</p>
              )
            ) : (
              <div className="mt-3 space-y-3">
                <p className="care-literal font-medium">{label(chosenRecord.id)}</p>
                <ChecklistConfirm
                  record={chosenRecord}
                  follow={follow}
                  onDone={() => {
                    setChosen(null)
                    setOrganize(false)
                  }}
                  onCancel={() => setChosen(null)}
                />
              </div>
            )}
          </Card>
        )}
        {follow.error && <ErrorBox onRetry={() => void follow.reload()}>{follow.error}</ErrorBox>}
        {!follow.habits && !follow.error && <div className="cuidado-skel h-40" aria-hidden="true" />}
        {follow.habits && habits.length === 0 && <Empty>{t("empty")}</Empty>}
        <ul className="grid gap-4 lg:grid-cols-2" id="habitos-lista">
          {habits.map((h) => {
            const record = instructions.records?.find((r) => r.id === h.schedule.instructionId)
            const name = habitName(h, instructions.records, ti, td)
            const w = weekOf(h)
            const holder = h.today.find((o) => o.coordination?.length)?.coordination?.[0]
            return (
              <li key={h.schedule.id} className="cuidado-card p-5" id={`hab-card-${h.schedule.id}`}>
                <h2 className="care-literal text-[1.125rem] font-medium">{name}</h2>
                <div className="mt-2 flex flex-wrap gap-2">{record && <OriginTag record={record} />}</div>
                <p className="mt-2 text-[0.9375rem] text-care-muted">
                  {t("since", { date: longDay(locale, h.schedule.config.start), zone: zoneLabel(h.schedule.config.zone, ti) })}
                </p>
                {h.today.length > 0 ? (
                  <ul className="mt-2 divide-y divide-care-line" aria-label={t("todayLabel", { name })}>
                    {h.today.map((o) => (
                      <OccasionRow key={o.key} habit={h} occasion={o} name={name} follow={follow} enabled={enabled} named={false} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-care-muted">{t("nothingToday")}</p>
                )}
                <div className="mt-2 space-y-3 border-t border-care-line pt-3">
                  <p className="font-medium">
                    {t("weekCount", { done: w.done, total: w.total })}
                  </p>
                  <WeekStrip habit={h} />
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-care-line pt-3">
                  <p className="flex w-full items-center gap-2 text-[0.9375rem] text-care-muted">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    {holder ? t("holder", { name: firstName(holder.name), date: formatDateTime(locale, holder.until, { day: "numeric", month: "long" }) }) : t("noHolder")}
                  </p>
                  <Link href={`${base}/habitos?schedule=${h.schedule.id}#seguimiento`} className={`cuidado-btn-outline ${btnSm}`}>
                    <History className="h-5 w-5" aria-hidden="true" />
                    {t("history")}
                  </Link>
                  <Link href={`${base}/integrantes`} className={`cuidado-btn-ghost ${btnSm}`}>
                    <Users className="h-5 w-5" aria-hidden="true" />
                    {t("whoInCharge")}
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
        <details className="cuidado-card p-5" open={Boolean(params.get("schedule"))}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
            <History className="h-5 w-5 text-care-purple-ink" aria-hidden="true" />
            {t("fullLog")}
          </summary>
          <p className="mt-2 text-[0.9375rem] text-care-muted">{t("fullLogHelp")}</p>
          <div className="proto-legacy mt-3">
            <CareFollowUp patient={patient} enabled={enabled} onDenied={onDenied} instructions={instructions.records ?? []} />
          </div>
        </details>
        <CareAssistanceSettings />
      </ScreenBody>
    </CareAssistanceProvider>
  )
}
