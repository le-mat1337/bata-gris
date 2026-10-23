"use client"
import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Bell, Check, History, List, Users } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { deliveryLabels } from "@/lib/care/deliveries"
import { CareFollowUp } from "../follow-up-panel"
import { CareAssistanceProvider, CareAssistanceSettings } from "../assistance-provider"
import { useInstructions } from "../proto/use-instructions"
import { useFollow, type Habit } from "../proto/use-follow"
import { firstName } from "../proto/people"
import { ChecklistConfirm, zoneLabel } from "../proto/habit-confirm"
import { Card, Empty, ErrorBox, Note, OriginTag, PageHead, ScreenBody, btnSm } from "./ui"
import { circleBase, hubBack } from "./hub"
import { habitName, OccasionRow, weekOf } from "./today"

// Hábitos (mockup 18): lo de hoy con confirmación, «N de M ocasiones con registro» y la semana día por
// día con texto. Sin rachas, porcentajes ni barras (C-08); «sin registro» no es «no realizada» (C-09).

const NOT_DAILY = new Set(["alarms", "followUp"])
const DAY = ["D", "L", "M", "M", "J", "V", "S"]
const longDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })
const dayName = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric" })

function WeekStrip({ habit }: { habit: Habit }) {
  const w = weekOf(habit)
  return (
    <ul className="grid grid-cols-7 gap-1" aria-label="Esta semana, día por día">
      {w.days.map((d) => {
        const full = d.total > 0 && d.done === d.total,
          some = d.done > 0 && !full
        const text = d.total === 0 ? "sin ocasión" : full ? "con registro" : some ? `${d.done} de ${d.total} con registro` : "sin registro"
        return (
          <li key={d.day} className="flex flex-col items-center gap-1">
            <span className={`text-[0.8125rem] ${d.today ? "font-medium text-care-ink" : "text-care-muted"}`} aria-hidden="true">
              {DAY[new Date(d.day + "T12:00:00").getDay()]}
            </span>
            <span className={`grid h-9 w-9 place-items-center rounded-full text-[0.8125rem] ${full ? "bg-care-green-soft text-care-green-ink" : d.total === 0 ? "text-care-subtle" : "bg-care-bg2 text-care-muted"} ${d.today ? "ring-2 ring-care-line-strong" : ""}`} aria-hidden="true">
              {full ? <Check className="h-4 w-4" /> : d.total === 0 ? "·" : some ? `${d.done}/${d.total}` : "—"}
            </span>
            <span className="sr-only">
              {d.today ? "Hoy, " : ""}
              {dayName(d.day)}: {text}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export function HabitsScreen({ patient, enabled, onDenied }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void }) {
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
    return r ? (r.current.professionalSource ? (r.current.content.receivedText ?? deliveryLabels[r.current.professionalSource.field]) : (r.current.content.receivedText ?? "")) : ""
  }
  const chosenRecord = instructions.records?.find((r) => r.id === chosen)
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody>
        <PageHead
          title="Hábitos y avisos"
          sub={patient.name}
          back={hubBack(patient)}
          actions={
            <>
              <Link href={`${base}/avisos`} className="cuidado-btn-outline">
                <Bell className="h-5 w-5" aria-hidden="true" />
                Avisos
              </Link>
              <button type="button" className="cuidado-btn-outline" disabled={!enabled} aria-expanded={organize} onClick={() => setOrganize((v) => !v)}>
                <List className="h-5 w-5" aria-hidden="true" />
                Organizar otra indicación
              </button>
            </>
          }
        />
        <Note>Se cuenta lo que se registra: sin registro no significa que no se hizo. No mostramos porcentajes ni rachas.</Note>
        {organize && (
          <Card label="organizar">
            <h2 id="organizar" className="text-[1.0625rem] font-medium">
              Organizar como checklist
            </h2>
            {!chosenRecord ? (
              candidates.length ? (
                <ul className="mt-2 divide-y divide-care-line">
                  {candidates.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <span className="care-literal min-w-0 flex-1">{label(r.id)}</span>
                      <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setChosen(r.id)}>
                        Organizar
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-care-muted">Todas las indicaciones que se pueden organizar ya están en el checklist. Las nuevas se cargan en Indicaciones.</p>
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
        {follow.habits && habits.length === 0 && <Empty>Todavía no hay indicaciones organizadas como checklist. Cuando organices una, aparece acá para registrar día a día.</Empty>}
        <ul className="grid gap-4 lg:grid-cols-2" id="habitos-lista">
          {habits.map((h) => {
            const record = instructions.records?.find((r) => r.id === h.schedule.instructionId)
            const name = habitName(h, instructions.records)
            const w = weekOf(h)
            const holder = h.today.find((o) => o.coordination?.length)?.coordination?.[0]
            return (
              <li key={h.schedule.id} className="cuidado-card p-5" id={`hab-card-${h.schedule.id}`}>
                <h2 className="care-literal text-[1.125rem] font-medium">{name}</h2>
                <div className="mt-2 flex flex-wrap gap-2">{record && <OriginTag record={record} />}</div>
                <p className="mt-2 text-[0.875rem] text-care-muted">
                  Desde el {longDay(h.schedule.config.start)} · hora de {zoneLabel(h.schedule.config.zone)}
                </p>
                {h.today.length > 0 ? (
                  <ul className="mt-2 divide-y divide-care-line" aria-label={`Hoy: ${name}`}>
                    {h.today.map((o) => (
                      <OccasionRow key={o.key} habit={h} occasion={o} name={name} follow={follow} enabled={enabled} named={false} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-care-muted">Hoy no hay ocasiones para registrar.</p>
                )}
                <div className="mt-2 space-y-3 border-t border-care-line pt-3">
                  <p className="font-medium">
                    Esta semana: {w.done} de {w.total} {w.total === 1 ? "ocasión" : "ocasiones"} con registro
                  </p>
                  <WeekStrip habit={h} />
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-care-line pt-3">
                  <p className="flex w-full items-center gap-2 text-[0.9375rem] text-care-muted">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    {holder ? `Se ocupa ${firstName(holder.name)} hasta el ${new Date(holder.until).toLocaleDateString("es-AR", { day: "numeric", month: "long" })}` : "Nadie se ocupa todavía"}
                  </p>
                  <Link href={`${base}/habitos?schedule=${h.schedule.id}#seguimiento`} className={`cuidado-btn-outline ${btnSm}`}>
                    <History className="h-5 w-5" aria-hidden="true" />
                    Historial
                  </Link>
                  <Link href={`${base}/integrantes`} className={`cuidado-btn-ghost ${btnSm}`}>
                    <Users className="h-5 w-5" aria-hidden="true" />
                    Quién se ocupa
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
        <details className="cuidado-card p-5" open={Boolean(params.get("schedule"))}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
            <History className="h-5 w-5 text-care-purple-ink" aria-hidden="true" />
            Registro completo y organización
          </summary>
          <p className="mt-2 text-[0.9375rem] text-care-muted">Historial de cada ocasión, otros días y horarios, y la organización completa de cada indicación.</p>
          <div className="proto-legacy mt-3">
            <CareFollowUp patient={patient} enabled={enabled} onDenied={onDenied} instructions={instructions.records ?? []} />
          </div>
        </details>
        <CareAssistanceSettings />
      </ScreenBody>
    </CareAssistanceProvider>
  )
}
