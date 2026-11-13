"use client"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import * as AlertDialog from "@radix-ui/react-alert-dialog"
import { ArrowLeft, ArrowRight, CircleAlert, CircleCheck, ClipboardList, History, LifeBuoy, Lock, Trash2, TriangleAlert, type LucideIcon } from "lucide-react"
import { TOTAL_ITEMS, banda, burdenListSchema, calcularZarit, instrumentoZarit, perfilesZarit, proximaEvaluacion, textoCon, textosZarit, type Banda, type BurdenItem } from "@/lib/care/zarit"
import { contentLanguage } from "@/lib/i18n/config"
import { useFormat } from "@/lib/i18n/use-format"
import type { PersonalProfileState } from "../proto/profile"
import { useToast } from "../proto/shell"
import { RecursosApoyo } from "./recursos"
import { Card, CardTitle, Choices, Empty, ErrorBox, Note, btnSm } from "./ui"

// CU-10: Escala de sobrecarga del cuidador (Zarit). Excepción documentada a C-08: el puntaje y el color
// del nivel se muestran solo en estas pantallas, con consentimiento, aviso de que es orientativa y
// lenguaje sin culpas. Respuestas y borrador viven en la cuenta (nunca en el navegador).
// ADR-042: los textos de pantalla siguen el idioma; los ítems y las opciones son los del instrumento licenciado
// (instrumentoZarit). Si no coinciden con la pantalla, llevan su `lang` y una nota lo explica.

const TONO: Record<Banda["color"], { soft: string; ink: string; fill: string; icon: LucideIcon }> = {
  verde: { soft: "bg-care-green-soft", ink: "text-care-green-ink", fill: "var(--care-green-soft)", icon: CircleCheck },
  amarillo: { soft: "bg-care-amber-soft", ink: "text-care-amber-ink", fill: "var(--care-amber-soft)", icon: CircleAlert },
  naranja: { soft: "bg-care-rose-soft", ink: "text-care-rose-ink", fill: "var(--care-rose-soft)", icon: TriangleAlert },
  rojo: { soft: "bg-care-danger-soft", ink: "text-care-danger-ink", fill: "var(--care-danger-soft)", icon: TriangleAlert },
}
// Fechas en el idioma de la pantalla: «26 de octubre de 2026» · «October 26, 2026».
function useFechas() {
  const fmt = useFormat()
  return {
    fecha: (iso: string, zona: string) => fmt.dateTime(iso, { day: "numeric", month: "long", year: "numeric", timeZone: zona }),
    dia: (d: string) => fmt.dateTime(d + "T12:00:00Z", { day: "numeric", month: "long", timeZone: "UTC" }),
    corto: (iso: string, zona: string) => fmt.dateTime(iso, { day: "numeric", month: "short", timeZone: zona }),
  }
}
const hoyEn = (zona: string) => new Date().toLocaleDateString("en-CA", { timeZone: zona })

export function useBurden(enabled: boolean) {
  const T = textosZarit(useLocale())
  const [items, setItems] = useState<BurdenItem[] | null>(null)
  const [error, setError] = useState("")
  const reload = useCallback(async () => {
    try {
      const r = await fetch("/api/care/burden", { cache: "no-store" })
      if (!r.ok) throw Error()
      setItems(burdenListSchema.parse(await r.json()).items)
      setError("")
    } catch {
      setError(T.errores.consulta)
    }
  }, [T])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  return { items, error, reload, setItems }
}
export type BurdenState = ReturnType<typeof useBurden>

/** Recordatorio de la escala: fecha en que toca repetirla, si la persona lo eligió. */
export function recordatorioEscala(profile: PersonalProfileState, burden: BurdenState, zona: string) {
  const ultima = burden.items?.[0]
  const meses = profile.data?.zaritRecordatorioMeses
  if (!ultima || !meses) return null
  const proxima = proximaEvaluacion(ultima.takenAt, meses, zona)
  return { proxima, toca: proxima <= hoyEn(zona) }
}

function Nivel({ perfil, nivel }: { perfil: string; nivel: string }) {
  const b = banda(perfil, nivel, useLocale())
  if (!b) return <span className="cuidado-tag bg-care-bg2 text-care-ink">{nivel}</span>
  const t = TONO[b.color]
  return (
    <span className={`cuidado-tag ${t.soft} ${t.ink}`}>
      <t.icon className="h-3.5 w-3.5" aria-hidden="true" />
      {b.etiqueta}
    </span>
  )
}

/* Tarjeta de entrada en Bienestar: sin puntaje ni nivel (C-08 fuera de la escala). */
export function SobrecargaEntrada({ profile, burden, zona }: { profile: PersonalProfileState; burden: BurdenState; zona: string }) {
  const T = textosZarit(useLocale()), { fecha, dia } = useFechas()
  const ultima = burden.items?.[0]
  const rec = recordatorioEscala(profile, burden, zona)
  const borrador = profile.data?.zaritBorrador
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="zb-entrada" className="space-y-3">
      <CardTitle id="zb-entrada" icon={ClipboardList}>
        {T.entrada.titulo}
      </CardTitle>
      <p className="text-care-muted">{T.entrada.texto}</p>
      {rec?.toca ? (
        <p className="rounded-2xl bg-care-purple-soft p-3 text-[0.9375rem]">{textoCon(T.entrada.toca, { fecha: fecha(ultima!.takenAt, zona) })}</p>
      ) : rec ? (
        <p className="text-[0.9375rem]">{textoCon(T.entrada.proxima, { fecha: dia(rec.proxima) })}</p>
      ) : ultima ? (
        <p className="text-[0.9375rem]">{textoCon(T.entrada.ultima, { fecha: fecha(ultima.takenAt, zona) })}</p>
      ) : null}
      {borrador && <p className="text-[0.9375rem] font-medium">{T.entrada.borrador}</p>}
      <div className="flex flex-wrap gap-2">
        <Link href="/cuidado/bienestar/sobrecarga" className={`cuidado-btn ${btnSm}`}>
          {borrador ? T.intro.continuar : T.intro.empezar}
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </Link>
        {ultima && (
          <Link href="/cuidado/bienestar/sobrecarga/historial" className={`cuidado-btn-outline ${btnSm}`}>
            <History className="h-5 w-5" aria-hidden="true" />
            {T.intro.historial}
          </Link>
        )}
      </div>
    </Card>
  )
}

type Paso = "intro" | "consentimiento" | "pregunta" | "resultado"
export function SobrecargaEscala({ profile, burden, pais }: { profile: PersonalProfileState; burden: BurdenState; pais: string | null | undefined }) {
  const toast = useToast()
  const locale = useLocale(), t = useTranslations("careWellbeing")
  const T = textosZarit(locale), inst = instrumentoZarit(locale)
  // Ítems y opciones en otro idioma que la pantalla (español licenciado en la pantalla en inglés): su `lang` y una nota.
  const itemLang = inst.idioma === contentLanguage(locale) ? undefined : inst.idioma
  const notaIdioma = itemLang ? (
    <p lang={contentLanguage(locale)} className="rounded-2xl bg-care-bg2 p-3 text-[0.9375rem]">{t("burden.spanishItems")}</p>
  ) : inst.traduccionPropia ? (
    <p className="rounded-2xl bg-care-bg2 p-3 text-[0.9375rem]">{t("burden.ownTranslation")}</p>
  ) : null
  const borrador = profile.data?.zaritBorrador ?? null
  const [step, setStep] = useState<Paso>("intro")
  const [acepta, setAcepta] = useState(false)
  const [sinConsentimiento, setSinConsentimiento] = useState(false)
  const [respuestas, setRespuestas] = useState<(number | null)[]>(() => Array(TOTAL_ITEMS).fill(null))
  const [paso, setPaso] = useState(0)
  const [id, setId] = useState("")
  const [iniciado, setIniciado] = useState("")
  const [falta, setFalta] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState("")
  const [resultado, setResultado] = useState<{ total: number; level: string; respuestas: number[] } | null>(null)
  const foco = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (step !== "intro") foco.current?.focus()
  }, [step, paso])

  // El avance se guarda en la cuenta en cada respuesta: si la persona sale, retoma en la primera sin responder.
  const guardar = (r: (number | null)[], p: number, i = id, ini = iniciado) =>
    void profile.save({ zaritBorrador: { id: i, respuestas: r, paso: p, iniciadoEl: ini, consentimiento: true } }).catch(() => toast(t("burden.progressError"), "error"))
  function continuar() {
    if (!borrador) return
    setRespuestas(borrador.respuestas)
    // Se retoma en la primera pregunta sin responder (un guardado por respuesta, sin depender del último paso).
    const pendiente = borrador.respuestas.indexOf(null)
    setPaso(pendiente === -1 ? TOTAL_ITEMS - 1 : pendiente)
    setId(borrador.id)
    setIniciado(borrador.iniciadoEl)
    setStep("pregunta")
  }
  function aceptar() {
    if (!acepta) return setSinConsentimiento(true)
    const nuevo = crypto.randomUUID(),
      ini = new Date().toISOString(),
      r = Array(TOTAL_ITEMS).fill(null)
    setId(nuevo)
    setIniciado(ini)
    setRespuestas(r)
    setPaso(0)
    setStep("pregunta")
    guardar(r, 0, nuevo, ini)
  }
  function elegir(v: number) {
    const r = respuestas.map((x, i) => (i === paso ? v : x))
    setRespuestas(r)
    setFalta(false)
    guardar(r, paso)
  }
  function siguiente() {
    if (respuestas[paso] === null) return setFalta(true)
    if (paso < TOTAL_ITEMS - 1) setPaso(paso + 1)
    else void enviar()
  }
  async function enviar() {
    const r = respuestas as number[]
    setEnviando(true)
    setError("")
    try {
      const res = await fetch("/api/care/burden", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, respuestas: r, perfil: inst.perfil, consentimiento: true }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw Error(d.error || T.errores.guardar)
      setResultado({ total: d.total, level: d.level, respuestas: r })
      setStep("resultado")
      await profile.save({ zaritBorrador: null }).catch(() => {})
      void burden.reload()
    } catch (e) {
      setError(e instanceof TypeError ? T.errores.guardar : (e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  if (step === "intro")
    return (
      <Card className="space-y-4">
        <h2 className="text-[1.375rem] font-medium">{T.intro.titulo}</h2>
        <p>{T.intro.que_mide}</p>
        <p className="font-medium">{T.intro.duracion}</p>
        <p className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]">{T.intro.aviso}</p>
        {notaIdioma}
        <Note icon={Lock}>{T.intro.privacidad}</Note>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {borrador ? (
            <>
              <button type="button" className="cuidado-btn" disabled={!profile.data} onClick={continuar}>
                {T.intro.continuar}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <button type="button" className="cuidado-btn-outline" onClick={() => setStep("consentimiento")}>
                {T.intro.de_nuevo}
              </button>
            </>
          ) : (
            <button type="button" className="cuidado-btn" disabled={!profile.data} onClick={() => setStep("consentimiento")}>
              {T.intro.empezar}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          {burden.items && burden.items.length > 0 && (
            <Link href="/cuidado/bienestar/sobrecarga/historial" className="cuidado-btn-ghost">
              <History className="h-5 w-5" aria-hidden="true" />
              {T.intro.historial}
            </Link>
          )}
        </div>
      </Card>
    )
  if (step === "consentimiento")
    return (
      <Card className="space-y-4">
        <h2 ref={foco} tabIndex={-1} className="text-[1.375rem] font-medium outline-none">
          {T.consentimiento.titulo}
        </h2>
        <p>{T.consentimiento.texto}</p>
        <label className="flex items-start gap-3 rounded-2xl border border-care-line-strong p-4">
          <input type="checkbox" className="mt-0.5 h-6 w-6 shrink-0 accent-care-purple" checked={acepta} aria-describedby={sinConsentimiento ? "zb-sin-consentimiento" : undefined} onChange={(e) => (setAcepta(e.target.checked), setSinConsentimiento(false))} />
          <span>{T.consentimiento.casilla}</span>
        </label>
        {sinConsentimiento && (
          <p id="zb-sin-consentimiento" role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
            {T.consentimiento.falta}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" className="cuidado-btn-outline" onClick={() => setStep("intro")}>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            {T.pregunta.atras}
          </button>
          <button type="button" className="cuidado-btn sm:flex-1" onClick={aceptar}>
            {T.consentimiento.seguir}
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </Card>
    )
  if (step === "pregunta") {
    const item = inst.items[paso]
    const ultima = paso === TOTAL_ITEMS - 1
    return (
      <Card className="space-y-5">
        <div className="space-y-2">
          <p id="zb-progreso" className="text-[0.9375rem] font-medium text-care-muted">
            {textoCon(T.pregunta.progreso, { n: paso + 1, total: TOTAL_ITEMS })}
          </p>
          <div role="progressbar" aria-labelledby="zb-progreso" aria-valuemin={1} aria-valuemax={TOTAL_ITEMS} aria-valuenow={paso + 1} className="h-2.5 overflow-hidden rounded-full bg-care-bg2">
            <div className="h-full rounded-full bg-care-purple-ink transition-[width]" style={{ width: `${((paso + 1) / TOTAL_ITEMS) * 100}%` }} />
          </div>
        </div>
        <fieldset aria-describedby={`zb-ayuda${falta ? " zb-falta" : ""}`}>
          <legend className="w-full">
            <h2 ref={foco} tabIndex={-1} lang={itemLang} className="text-[1.375rem] font-medium leading-snug outline-none">
              {item.texto}
            </h2>
          </legend>
          <p id="zb-ayuda" className="cuidado-hint mb-3 mt-1">
            {T.pregunta.leyenda}
          </p>
          <div className="grid gap-2">
            {inst.opciones.map((o) => {
              const on = respuestas[paso] === o.valor
              return (
                <label key={o.valor} lang={itemLang} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 text-[1.0625rem] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-care-purple ${on ? "border-care-purple bg-care-purple-soft font-medium text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}>
                  <input type="radio" name={`zb-${paso}`} value={o.valor} checked={on} onChange={() => elegir(o.valor)} className="h-5 w-5 shrink-0 accent-care-purple" />
                  {o.texto}
                </label>
              )
            })}
          </div>
        </fieldset>
        {notaIdioma}
        {falta && (
          <p id="zb-falta" role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
            {T.pregunta.falta}
          </p>
        )}
        {error && <ErrorBox onRetry={() => void enviar()}>{error}</ErrorBox>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" className="cuidado-btn-outline" disabled={enviando} onClick={() => (paso > 0 ? setPaso(paso - 1) : setStep("intro"))}>
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            {T.pregunta.atras}
          </button>
          <button type="button" className="cuidado-btn sm:flex-1" disabled={enviando} onClick={siguiente}>
            {enviando ? T.resultado.guardando : ultima ? T.pregunta.ver_resultado : T.pregunta.siguiente}
            {!enviando && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
        <p className="text-[0.9375rem] text-care-muted">{T.pregunta.guardado}</p>
      </Card>
    )
  }
  if (!resultado) return null
  const calc = calcularZarit(resultado.respuestas, inst.perfil)
  const b = banda(inst.perfil, resultado.level, locale) ?? banda(inst.perfil, calc.nivel, locale)!
  const tono = TONO[b.color]
  const msg = T.mensajes[calc.mensajeClave as keyof typeof T.mensajes]
  const intensa = calc.mensajeClave === "intensa"
  const meses = profile.data?.zaritRecordatorioMeses
  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <h2 ref={foco} tabIndex={-1} className="text-[1.375rem] font-medium outline-none">
          {T.resultado.titulo}
        </h2>
        <div className={`space-y-1 rounded-2xl p-4 ${tono.soft}`}>
          <p className={`flex items-center gap-2 font-medium ${tono.ink}`}>
            <tono.icon className="h-5 w-5" aria-hidden="true" />
            {b.etiqueta}
          </p>
          <p className="num text-[1.75rem] font-medium text-care-ink">{textoCon(T.resultado.puntaje, { total: resultado.total })}</p>
        </div>
        <p className="text-[1.125rem] font-medium">{msg.titulo}</p>
        <p>{msg.texto}</p>
        {intensa && (
          <a href="#zb-recursos" className="cuidado-btn w-full sm:w-auto">
            <LifeBuoy className="h-5 w-5" aria-hidden="true" />
            {T.resultado.recursos}
          </a>
        )}
        <div>
          <h3 className="font-medium">{T.resultado.recomendaciones}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {msg.recomendaciones.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
        <p className="text-[0.9375rem] text-care-muted">
          {T.intro.aviso} {textoCon(T.resultado.cortes, { perfil: perfilesZarit(locale)[inst.perfil].cita })}
        </p>
      </Card>
      {intensa && <RecursosApoyo pais={pais} id="zb-recursos" />}
      <Card className="space-y-3">
        <Choices
          legend={T.resultado.repetir_titulo}
          name="zb-repetir"
          hint={`${T.resultado.repetir_ayuda} ${t("burden.repeatSuggestion", { months: b.repetirMeses })}`}
          options={[["1", t("burden.every1")], ["2", t("burden.every2")], ["3", t("burden.every3")], ["no", T.resultado.repetir_no]]}
          value={meses ? String(meses) : meses === null ? "no" : null}
          allowNone={false}
          onChange={(v) =>
            void profile
              .save({ zaritRecordatorioMeses: v === "no" || !v ? null : (Number(v) as 1 | 2 | 3) })
              .then(() => toast(v === "no" ? t("burden.noReminder") : T.resultado.repetir_guardado))
              .catch((e) => toast((e as Error).message, "error"))
          }
        />
      </Card>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Link href="/cuidado/bienestar/sobrecarga/historial" className="cuidado-btn-outline">
          <History className="h-5 w-5" aria-hidden="true" />
          {T.resultado.historial}
        </Link>
        <Link href="/cuidado/bienestar" className="cuidado-btn-ghost">
          {T.resultado.volver}
        </Link>
      </div>
    </div>
  )
}

/* Evolución: una sola serie (el título la nombra), bandas de nivel con su nombre, punto final rotulado,
   tooltip al pasar o enfocar cada punto y la tabla equivalente debajo. */
function useAncho() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(600)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}
function Evolucion({ items, zona }: { items: BurdenItem[]; zona: string }) {
  const locale = useLocale(), t = useTranslations("careWellbeing"), T = textosZarit(locale), { fecha, corto } = useFechas()
  const [ref, W] = useAncho()
  const [activo, setActivo] = useState<number | null>(null)
  const serie = [...items].reverse()
  const H = 240,
    m = { l: 34, r: 16, t: 14, b: 30 }
  const pw = W - m.l - m.r,
    ph = H - m.t - m.b
  const y = (v: number) => m.t + ph - (v / 88) * ph
  const x = (i: number) => (serie.length === 1 ? m.l + pw / 2 : m.l + (i * pw) / (serie.length - 1))
  const bandas = perfilesZarit(locale)[instrumentoZarit(locale).perfil].bandas
  const etiqueta = (it: BurdenItem) => banda(it.profile, it.level, locale)?.etiqueta ?? it.level
  const linea = serie.map((it, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(it.total).toFixed(1)}`).join(" ")
  const a = activo === null ? null : serie[activo]
  // Marcas del eje: 0, 88 y los cortes de nivel, sin encimarse (al menos 14 px entre una y otra).
  const marcas = [0, 88, ...bandas.slice(1).map((b) => b.desde)].reduce<number[]>((acc, v) => (acc.every((u) => Math.abs(y(u) - y(v)) >= 14) ? [...acc, v] : acc), [])
  return (
    <div ref={ref} className="w-full">
      <svg width={W} height={H} role="group" aria-label={t("burden.chartLabel", { title: T.historial.grafico })} className="block overflow-visible">
        {bandas.map((b) => (
          <rect key={b.nivel} x={m.l} y={y(b.hasta === 88 ? 88 : b.hasta + 1)} width={pw} height={y(b.desde) - y(b.hasta === 88 ? 88 : b.hasta + 1)} fill={TONO[b.color].fill} />
        ))}
        {marcas.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={m.l + pw} y1={y(v)} y2={y(v)} stroke="var(--care-line)" strokeWidth={1} />
            <text x={m.l - 6} y={y(v) + 4} fontSize={12} textAnchor="end" fill="var(--care-muted)">
              {v}
            </text>
          </g>
        ))}
        <text x={m.l} y={H - 8} fontSize={12} fill="var(--care-muted)">
          {corto(serie[0].takenAt, zona)}
        </text>
        {serie.length > 1 && (
          <text x={m.l + pw} y={H - 8} fontSize={12} textAnchor="end" fill="var(--care-muted)">
            {corto(serie.at(-1)!.takenAt, zona)}
          </text>
        )}
        {serie.length > 1 && <path d={linea} fill="none" stroke="var(--care-purple-ink)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {serie.map((it, i) => (
          <g key={it.id}>
            <circle cx={x(i)} cy={y(it.total)} r={5} fill="var(--care-purple-ink)" stroke="var(--care-surface)" strokeWidth={2} />
            <circle
              cx={x(i)}
              cy={y(it.total)}
              r={14}
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={t("burden.pointLabel", { date: fecha(it.takenAt, zona), total: it.total, level: etiqueta(it) })}
              className="cursor-pointer outline-none focus-visible:stroke-care-purple focus-visible:[stroke-width:3]"
              onMouseEnter={() => setActivo(i)}
              onMouseLeave={() => setActivo(null)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo(null)}
            />
          </g>
        ))}
        <text x={x(serie.length - 1) + (serie.length === 1 ? 10 : -10)} y={y(serie.at(-1)!.total) - 10} fontSize={13} fontWeight={600} textAnchor={serie.length === 1 ? "start" : "end"} fill="var(--care-ink)">
          {serie.at(-1)!.total}
        </text>
        {a && activo !== null && (
          <g pointerEvents="none" transform={`translate(${Math.min(Math.max(x(activo) - 100, m.l), m.l + pw - 200)},${Math.max(y(a.total) - 64, 2)})`}>
            <rect width={200} height={48} rx={10} fill="var(--care-ink)" />
            <text x={10} y={20} fontSize={12} fill="var(--care-surface)">
              {fecha(a.takenAt, zona)}
            </text>
            <text x={10} y={38} fontSize={13} fontWeight={600} fill="var(--care-surface)">
              {t("burden.tooltip", { total: a.total, level: etiqueta(a) })}
            </text>
          </g>
        )}
      </svg>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem] text-care-muted" aria-label={t("burden.levels")}>
        {bandas.map((b) => (
          <li key={b.nivel} className="flex items-center gap-2">
            <span className={`h-3 w-3 rounded-sm border border-care-line-strong ${TONO[b.color].soft}`} aria-hidden="true" />
            {b.desde}–{b.hasta} · {b.etiqueta}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SobrecargaHistorial({ profile, burden, zona }: { profile: PersonalProfileState; burden: BurdenState; zona: string }) {
  const toast = useToast()
  const t = useTranslations("careWellbeing"), tc = useTranslations("common"), T = textosZarit(useLocale()), { fecha } = useFechas()
  const [borrar, setBorrar] = useState(false)
  const [busy, setBusy] = useState(false)
  async function borrarTodo() {
    setBusy(true)
    try {
      const r = await fetch("/api/care/burden", { method: "DELETE" })
      if (!r.ok) throw Error()
      await profile.save({ zaritBorrador: null }).catch(() => {})
      burden.setItems([])
      setBorrar(false)
      toast(T.historial.borrado)
    } catch {
      toast(T.errores.borrar, "error")
    } finally {
      setBusy(false)
    }
  }
  if (burden.error) return <ErrorBox onRetry={() => void burden.reload()}>{burden.error}</ErrorBox>
  if (!burden.items) return <div className="cuidado-skel h-48" aria-hidden="true" />
  if (burden.items.length === 0)
    return (
      <Card className="space-y-3">
        <Empty>{T.historial.vacio}</Empty>
        <Link href="/cuidado/bienestar/sobrecarga" className="cuidado-btn w-full sm:w-auto">
          {T.intro.empezar}
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </Card>
    )
  return (
    <div className="space-y-5">
      {/* i18n-ignore: «label» de Card es el id de aria-labelledby, no texto */}
      <Card label="zb-evolucion" className="space-y-3">
        <CardTitle id="zb-evolucion" icon={History}>
          {T.historial.grafico}
        </CardTitle>
        <Evolucion items={burden.items} zona={zona} />
      </Card>
      {/* i18n-ignore: «label» de Card es el id de aria-labelledby, no texto */}
      <Card label="zb-tabla" className="space-y-3">
        <CardTitle id="zb-tabla" icon={ClipboardList}>
          {T.historial.titulo}
        </CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[0.9375rem]">
            <caption className="sr-only">{T.historial.tabla}</caption>
            <thead>
              <tr className="border-b border-care-line text-[0.9375rem] text-care-muted">
                <th scope="col" className="py-2 pr-3 font-normal">{T.historial.fecha}</th>
                <th scope="col" className="py-2 pr-3 font-normal">{T.historial.puntaje}</th>
                <th scope="col" className="py-2 font-normal">{T.historial.nivel}</th>
              </tr>
            </thead>
            <tbody>
              {burden.items.map((it) => (
                <tr key={it.id} className="border-b border-care-line last:border-0">
                  <td className="py-3 pr-3">{fecha(it.takenAt, zona)}</td>
                  <td className="num py-3 pr-3">{t("burden.outOf88", { total: it.total })}</td>
                  <td className="py-3">
                    <Nivel perfil={it.profile} nivel={it.level} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Link href="/cuidado/bienestar/sobrecarga" className="cuidado-btn">
          {T.historial.nueva}
        </Link>
        <button type="button" className="cuidado-btn-ghost !text-care-danger-ink hover:!bg-care-danger-soft" onClick={() => setBorrar(true)}>
          <Trash2 className="h-5 w-5" aria-hidden="true" />
          {T.historial.borrar}
        </button>
      </div>
      <p className="text-[0.9375rem] text-care-muted">{T.intro.aviso}</p>
      <AlertDialog.Root open={borrar} onOpenChange={(o) => !busy && setBorrar(o)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-[#2a214866]" />
          <AlertDialog.Content className="cuidado-dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 p-6">
            <AlertDialog.Title className="text-[1.375rem]">{T.historial.borrar_titulo}</AlertDialog.Title>
            <AlertDialog.Description className="mt-3 text-care-muted">{T.historial.borrar_texto}</AlertDialog.Description>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="cuidado-btn sm:flex-1 !bg-none !bg-care-danger-ink" disabled={busy} onClick={() => void borrarTodo()}>
                {T.historial.borrar_si}
              </button>
              <AlertDialog.Cancel className="cuidado-btn-outline" disabled={busy}>
                {tc("ui.cancel")}
              </AlertDialog.Cancel>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  )
}
