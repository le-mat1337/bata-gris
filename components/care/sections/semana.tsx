"use client"
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { CalendarHeart, ChevronRight, History, RotateCcw, Trash2 } from "lucide-react"
import { consejo, partesSemana, preguntas, semanaDel, tendencia, weeklyListSchema, type Semana, type WeeklyItem } from "@/lib/care/semana"
import { useToast } from "../proto/shell"
import { deviceZone } from "../proto/use-follow"
import { RecursosApoyo } from "./recursos"
import { Card, CardTitle, Choices, ErrorBox, Note, btnSm } from "./ui"
import { EnlaceAvisos } from "../avisos/avisos-para-vos"

// C2 (minuta UX del 29/10, ADR-038): «¿Cómo fue tu semana?». Puntaje de bienestar de 0 a 100, orientativo y privado
// (C-08b: solo acá, en su tarjeta de Bienestar y en «Cómo estás vos» del inicio). Todo en violeta: es sobre la
// cuidadora. Sin semáforo ni color por nivel.

type Lista = { week: string; zone: string; items: WeeklyItem[] }

export function useSemana(enabled: boolean) {
  const t = useTranslations("careWellbeing")
  const [data, setData] = useState<Lista | null>(null)
  const [error, setError] = useState("")
  const reload = useCallback(async () => {
    try {
      const r = await fetch(`/api/care/weekly?zona=${encodeURIComponent(deviceZone())}`, { cache: "no-store", signal: AbortSignal.timeout(15000) })
      if (!r.ok) throw Error()
      const d = weeklyListSchema.parse(await r.json())
      setData({ week: d.week, zone: d.zone, items: d.items })
      setError("")
    } catch {
      setError(t("weekly.loadError"))
    }
  }, [t])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  const actual = data?.items.find((i) => i.weekStart === data.week) ?? null
  const anterior = data?.items.find((i) => i.weekStart < (data?.week ?? "")) ?? null
  return { data, error, reload, actual, anterior }
}
export type SemanaState = ReturnType<typeof useSemana>

/** Anillo con el puntaje: el número es texto; el anillo, decorativo con nombre accesible. Siempre violeta. */
export function Anillo({ score, size = 96 }: { score: number; size?: number }) {
  const t = useTranslations("careWellbeing")
  const r = 42
  const largo = 2 * Math.PI * r
  return (
    <span role="img" aria-label={t("weekly.ringLabel", { score })} className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" className="-rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#ecebfa" strokeWidth="10" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#6a4fc0" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(largo * score) / 100} ${largo}`} />
      </svg>
      <span aria-hidden="true" className="absolute font-semibold text-care-purple-ink" style={{ fontSize: size * 0.3 }}>
        {score}
      </span>
    </span>
  )
}

const semanaDe = (i: WeeklyItem): Semana => ({ sueno: i.sueno as Semana["sueno"], cansancio: i.cansancio as Semana["cansancio"], animo: i.animo as Semana["animo"], tiempo: i.tiempo as Semana["tiempo"], ayuda: i.ayuda })

/** Lo de la semana para el inicio y Bienestar: número, tendencia o la semana, y el enlace. */
export function ResumenSemana({ s }: { s: SemanaState }) {
  const t = useTranslations("careWellbeing"), locale = useLocale()
  const ultimo = s.actual ?? s.data?.items[0] ?? null
  if (!ultimo) return <p className="text-care-muted">{t("weekly.invite")}</p>
  const trend = s.actual ? tendencia(s.actual.score, s.anterior?.score ?? null) : null
  return (
    <div className="flex items-center gap-4">
      <Anillo score={ultimo.score} size={84} />
      <p className="min-w-0 flex-1">{trend ? t(`weekly.trend.${trend}`) : s.actual ? t("weekly.inNumber") : t("weekly.lastWeek", partesSemana(ultimo.weekStart, locale))}</p>
    </div>
  )
}

/** Enlace del check-in: invitar si falta el de esta semana; si no, ver la semana. */
export function EnlaceSemana({ s, className = "" }: { s: SemanaState; className?: string }) {
  const t = useTranslations("careWellbeing")
  return s.actual ? (
    <Link href="/cuidado/bienestar/semana" className={`cuidado-btn-ghost text-[0.9375rem] ${className}`}>
      {t("weekly.seeWeek")}
      <ChevronRight className="h-5 w-5" aria-hidden="true" />
    </Link>
  ) : (
    <Link href="/cuidado/bienestar/semana" className={`cuidado-btn ${btnSm} ${className}`}>
      <CalendarHeart className="h-5 w-5" aria-hidden="true" />
      {t("weekly.doCheckin")}
    </Link>
  )
}

/** Tarjeta en Bienestar «Hoy». */
export function SemanaTarjeta({ s }: { s: SemanaState }) {
  const t = useTranslations("careWellbeing")
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="bi-semana" className="space-y-3">
      <CardTitle id="bi-semana" icon={CalendarHeart}>
        {t("weekly.title")}
      </CardTitle>
      {s.error ? <ErrorBox onRetry={() => void s.reload()}>{s.error}</ErrorBox> : s.data ? <ResumenSemana s={s} /> : <div className="cuidado-skel h-20" aria-hidden="true" />}
      <EnlaceSemana s={s} />
    </Card>
  )
}

/** Pantalla del check-in: el formulario si falta el de esta semana (o se rehace), el resultado y el historial. */
export function SemanaPantalla({ s, pais }: { s: SemanaState; pais: string | null | undefined }) {
  const t = useTranslations("careWellbeing")
  const [rehacer, setRehacer] = useState(false)
  if (s.error) return <ErrorBox onRetry={() => void s.reload()}>{s.error}</ErrorBox>
  if (!s.data) return <div className="cuidado-skel h-64" aria-hidden="true" />
  const formulario = !s.actual || rehacer
  return (
    <div className="space-y-5">
      {formulario ? (
        <Formulario s={s} onGuardado={() => setRehacer(false)} />
      ) : (
        s.actual && <Resultado item={s.actual} anterior={s.anterior} pais={pais} onRehacer={() => setRehacer(true)} />
      )}
      <EnlaceAvisos>{t("weekly.remindWeekly")}</EnlaceAvisos>
      {s.data.items.length > 0 && <Historial s={s} />}
    </div>
  )
}

type Borrador = Partial<Semana>
function Formulario({ s, onGuardado }: { s: SemanaState; onGuardado: () => void }) {
  const toast = useToast()
  const t = useTranslations("careWellbeing"), PREGUNTAS = preguntas(t)
  const [r, setR] = useState<Borrador>({})
  const [acepto, setAcepto] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const completo = PREGUNTAS.every((p) => r[p.campo] !== undefined)
  async function guardar() {
    if (!completo) return setError(t("weekly.answerAll"))
    if (!acepto) return setError(t("errors.consentRequired"))
    setBusy(true)
    setError("")
    try {
      const res = await fetch("/api/care/weekly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: crypto.randomUUID(), zona: deviceZone(), ...r, consentimiento: true }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(d.error || t("weekly.saveError"))
      await s.reload()
      toast(t("weekly.saved"))
      onGuardado()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="semana-form" className="space-y-5">
      <CardTitle id="semana-form" icon={CalendarHeart}>
        {t("weekly.yourAnswers")}
      </CardTitle>
      {PREGUNTAS.map((p) => (
        <Choices
          key={p.campo}
          legend={p.titulo}
          name={`semana-${p.campo}`}
          hint={p.extremos?.join(" · ")}
          allowNone={false}
          options={p.opciones.map((o) => [String(o.valor), o.etiqueta] as const)}
          value={r[p.campo] === undefined ? null : String(r[p.campo])}
          onChange={(v) => v !== null && setR((prev) => ({ ...prev, [p.campo]: p.campo === "ayuda" ? v === "true" : Number(v) }))}
        />
      ))}
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} />
        <span>{t("weekly.consent")}</span>
      </label>
      {error && (
        <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem] text-care-danger-ink">
          {error}
        </p>
      )}
      <button type="button" className="cuidado-btn w-full justify-center" disabled={busy} onClick={() => void guardar()}>
        {busy ? t("weekly.saving") : t("weekly.save")}
      </button>
      <Note>{t("weekly.notice")}</Note>
    </Card>
  )
}

function Resultado({ item, anterior, pais, onRehacer }: { item: WeeklyItem; anterior: WeeklyItem | null; pais: string | null | undefined; onRehacer: () => void }) {
  const t = useTranslations("careWellbeing"), locale = useLocale()
  const trend = tendencia(item.score, anterior?.score ?? null)
  const c = consejo(semanaDe(item), item.score, t)
  return (
    <>
      {/* i18n-ignore: «label» de Card es el id de aria-labelledby, no texto */}
      <Card label="semana-resultado" className="space-y-4">
        <CardTitle id="semana-resultado" icon={CalendarHeart}>
          {t("weekly.yourWeek")}
        </CardTitle>
        <div className="flex flex-wrap items-center gap-5">
          <Anillo score={item.score} />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[1.125rem] font-medium">{trend ? t(`weekly.trend.${trend}`) : t("weekly.firstWeek")}</p>
            <p className="text-care-muted">{semanaDel(item.weekStart, t, locale)}</p>
          </div>
        </div>
        <p>{c.texto}</p>
        {c.enlace && (
          <Link href={c.enlace.href} className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
            {c.enlace.texto}
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}
        <Note>{t("weekly.notice")}</Note>
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={onRehacer}>
          <RotateCcw className="h-5 w-5" aria-hidden="true" />
          {t("weekly.redo")}
        </button>
      </Card>
      {c.recursos && <RecursosApoyo pais={pais} id="semana-recursos" />}
    </>
  )
}

function Historial({ s }: { s: SemanaState }) {
  const toast = useToast()
  const t = useTranslations("careWellbeing"), tc = useTranslations("common"), locale = useLocale()
  const [confirmar, setConfirmar] = useState(false)
  const [busy, setBusy] = useState(false)
  async function borrar() {
    setBusy(true)
    try {
      const r = await fetch("/api/care/weekly", { method: "DELETE" })
      if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || t("weekly.deleteError"))
      await s.reload()
      toast(t("weekly.deleted"))
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
      setConfirmar(false)
    }
  }
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="semana-historial" className="space-y-3">
      <CardTitle id="semana-historial" icon={History}>
        {t("weekly.yourWeeks")}
      </CardTitle>
      <ul className="divide-y divide-care-line">
        {s.data?.items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-2">
            <span>{semanaDel(i.weekStart, t, locale)}</span>
            <span className="num font-medium">· {i.score}</span>
          </li>
        ))}
      </ul>
      <Note>{t("weekly.notice")}</Note>
      {confirmar ? (
        <div role="group" aria-label={t("weekly.confirmLabel")} className="space-y-3 rounded-2xl bg-care-danger-soft p-4">
          <p className="text-[0.9375rem]">{t("weekly.confirmText")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void borrar()}>
              {busy ? t("weekly.deleting") : t("weekly.deleteAll")}
            </button>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setConfirmar(false)}>
              {tc("ui.cancel")}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`cuidado-btn-ghost ${btnSm} text-care-danger-ink`} onClick={() => setConfirmar(true)}>
          <Trash2 className="h-5 w-5" aria-hidden="true" />
          {t("weekly.deleteHistory")}
        </button>
      )}
    </Card>
  )
}
