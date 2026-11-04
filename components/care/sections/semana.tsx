"use client"
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { CalendarHeart, ChevronRight, History, RotateCcw, Trash2 } from "lucide-react"
import { AVISO, PREGUNTAS, TENDENCIA, consejo, semanaDel, tendencia, weeklyListSchema, weeklyMessages, type Semana, type WeeklyItem } from "@/lib/care/semana"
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
      setError("No pudimos consultar tu semana. Reintentá.")
    }
  }, [])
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
  const r = 42
  const largo = 2 * Math.PI * r
  return (
    <span role="img" aria-label={`Puntaje de bienestar: ${score} de 100`} className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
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
  const ultimo = s.actual ?? s.data?.items[0] ?? null
  if (!ultimo) return <p className="text-care-muted">¿Cómo fue tu semana? Son cinco preguntas: tarda un minuto.</p>
  const t = s.actual ? tendencia(s.actual.score, s.anterior?.score ?? null) : null
  return (
    <div className="flex items-center gap-4">
      <Anillo score={ultimo.score} size={84} />
      <p className="min-w-0 flex-1">{t ? TENDENCIA[t] : s.actual ? "Tu semana, en un número." : `Tu última semana: ${semanaDel(ultimo.weekStart).toLowerCase()}.`}</p>
    </div>
  )
}

/** Enlace del check-in: invitar si falta el de esta semana; si no, ver la semana. */
export function EnlaceSemana({ s, className = "" }: { s: SemanaState; className?: string }) {
  return s.actual ? (
    <Link href="/cuidado/bienestar/semana" className={`cuidado-btn-ghost text-[0.9375rem] ${className}`}>
      Ver tu semana
      <ChevronRight className="h-5 w-5" aria-hidden="true" />
    </Link>
  ) : (
    <Link href="/cuidado/bienestar/semana" className={`cuidado-btn ${btnSm} ${className}`}>
      <CalendarHeart className="h-5 w-5" aria-hidden="true" />
      Hacer el check-in semanal
    </Link>
  )
}

/** Tarjeta en Bienestar «Hoy». */
export function SemanaTarjeta({ s }: { s: SemanaState }) {
  return (
    <Card label="bi-semana" className="space-y-3">
      <CardTitle id="bi-semana" icon={CalendarHeart}>
        ¿Cómo fue tu semana?
      </CardTitle>
      {s.error ? <ErrorBox onRetry={() => void s.reload()}>{s.error}</ErrorBox> : s.data ? <ResumenSemana s={s} /> : <div className="cuidado-skel h-20" aria-hidden="true" />}
      <EnlaceSemana s={s} />
    </Card>
  )
}

/** Pantalla del check-in: el formulario si falta el de esta semana (o se rehace), el resultado y el historial. */
export function SemanaPantalla({ s, pais }: { s: SemanaState; pais: string | null | undefined }) {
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
      <EnlaceAvisos>Recordármelo cada semana</EnlaceAvisos>
      {s.data.items.length > 0 && <Historial s={s} />}
    </div>
  )
}

type Borrador = Partial<Semana>
function Formulario({ s, onGuardado }: { s: SemanaState; onGuardado: () => void }) {
  const toast = useToast()
  const [r, setR] = useState<Borrador>({})
  const [acepto, setAcepto] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const completo = PREGUNTAS.every((p) => r[p.campo] !== undefined)
  async function guardar() {
    if (!completo) return setError("Respondé las cinco preguntas.")
    if (!acepto) return setError(weeklyMessages.consent_required)
    setBusy(true)
    setError("")
    try {
      const res = await fetch("/api/care/weekly", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: crypto.randomUUID(), zona: deviceZone(), ...r, consentimiento: true }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(d.error || "No pudimos guardar. Reintentá.")
      await s.reload()
      toast("Guardamos tu semana")
      onGuardado()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card label="semana-form" className="space-y-5">
      <CardTitle id="semana-form" icon={CalendarHeart}>
        Tus respuestas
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
        <span>Acepto guardar mis respuestas y mi puntaje. Solo yo los veo: no los ve mi familia, los médicos ni nadie más.</span>
      </label>
      {error && (
        <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem] text-care-danger-ink">
          {error}
        </p>
      )}
      <button type="button" className="cuidado-btn w-full justify-center" disabled={busy} onClick={() => void guardar()}>
        {busy ? "Guardando…" : "Guardar y ver mi puntaje"}
      </button>
      <Note>{AVISO}</Note>
    </Card>
  )
}

function Resultado({ item, anterior, pais, onRehacer }: { item: WeeklyItem; anterior: WeeklyItem | null; pais: string | null | undefined; onRehacer: () => void }) {
  const t = tendencia(item.score, anterior?.score ?? null)
  const c = consejo(semanaDe(item), item.score)
  return (
    <>
      <Card label="semana-resultado" className="space-y-4">
        <CardTitle id="semana-resultado" icon={CalendarHeart}>
          Tu semana
        </CardTitle>
        <div className="flex flex-wrap items-center gap-5">
          <Anillo score={item.score} />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[1.125rem] font-medium">{t ? TENDENCIA[t] : "Tu primera semana registrada."}</p>
            <p className="text-care-muted">{semanaDel(item.weekStart)}</p>
          </div>
        </div>
        <p>{c.texto}</p>
        {c.enlace && (
          <Link href={c.enlace.href} className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
            {c.enlace.texto}
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}
        <Note>{AVISO}</Note>
        <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={onRehacer}>
          <RotateCcw className="h-5 w-5" aria-hidden="true" />
          Rehacer el de esta semana
        </button>
      </Card>
      {c.recursos && <RecursosApoyo pais={pais} id="semana-recursos" />}
    </>
  )
}

function Historial({ s }: { s: SemanaState }) {
  const toast = useToast()
  const [confirmar, setConfirmar] = useState(false)
  const [busy, setBusy] = useState(false)
  async function borrar() {
    setBusy(true)
    try {
      const r = await fetch("/api/care/weekly", { method: "DELETE" })
      if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || "No pudimos borrar. Reintentá.")
      await s.reload()
      toast("Borramos tu historial semanal")
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
      setConfirmar(false)
    }
  }
  return (
    <Card label="semana-historial" className="space-y-3">
      <CardTitle id="semana-historial" icon={History}>
        Tus semanas
      </CardTitle>
      <ul className="divide-y divide-care-line">
        {s.data?.items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-2">
            <span>{semanaDel(i.weekStart)}</span>
            <span className="num font-medium">· {i.score}</span>
          </li>
        ))}
      </ul>
      <Note>{AVISO}</Note>
      {confirmar ? (
        <div role="group" aria-label="Confirmar el borrado" className="space-y-3 rounded-2xl bg-care-danger-soft p-4">
          <p className="text-[0.9375rem]">¿Borrar todas tus semanas? Se borran de verdad y no se pueden recuperar.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`cuidado-btn ${btnSm}`} disabled={busy} onClick={() => void borrar()}>
              {busy ? "Borrando…" : "Sí, borrar todo"}
            </button>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} onClick={() => setConfirmar(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`cuidado-btn-ghost ${btnSm} text-care-danger-ink`} onClick={() => setConfirmar(true)}>
          <Trash2 className="h-5 w-5" aria-hidden="true" />
          Borrar mi historial
        </button>
      )}
    </Card>
  )
}
