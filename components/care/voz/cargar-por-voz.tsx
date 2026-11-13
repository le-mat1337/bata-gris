"use client"
import { useRef, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Check, Mic, PencilLine, RotateCcw, X } from "lucide-react"
import { assistReadSchema, type AssistResult } from "@/lib/care/assistance"
import { categoriaTexto } from "@/lib/care/expenses"
import { formatoMonto, nombreMoneda } from "@/lib/care/monedas"
import { fechaCorta, horaTexto, lecturaGasto, lecturaTurno, resolverGasto, resolverTurno, type GastoData, type TurnoData } from "@/lib/care/voz"
import { useFormat } from "@/lib/i18n/use-format"
import { useCareAssistance } from "../assistance-provider"
import { CareDictation } from "../care-dictation"
import { CareReader } from "../care-reader"
import { Card, CardTitle, Note, btnSm } from "../sections/ui"

// C3 (minuta UX del 29/10, ADR-039): «Cargar por voz» de un gasto o un turno. Reusa el dictado de CU-05 (grabar, enviar,
// revisar la transcripción) y pide a la asistencia que entienda los campos. Muestra y lee lo entendido; guardar es
// siempre un toque en «Sí, guardar». Una frase dentro del dictado nunca guarda nada. C4 (ADR-040): si se nombró una
// moneda distinta de la de la cuenta (`moneda`), se elige con un toque antes de guardar.

type Kind = "gasto" | "turno"
// Revisión final: un corte de red o una respuesta rara no se muestra en crudo; el pedido pudo procesarse igual (CU-05)
// (careExpenses.voice.errors.noResponse).
class Fallo extends Error {}
type Propuesta = { kind: "gasto"; data: GastoData; faltan: string[]; avisos: string[]; monedas: string[] | null } | { kind: "turno"; data: TurnoData; faltan: string[]; avisos: string[] }
const hoyLocal = () => new Date().toLocaleDateString("en-CA")

export function CargarPorVoz({ kind, persona, moneda = "ARS", onGuardar, onCorregir, onCerrar }: { kind: Kind; persona: string; moneda?: string; onGuardar: (data: GastoData | TurnoData) => Promise<void>; onCorregir: (data: GastoData | TurnoData) => void; onCerrar: () => void }) {
  const assistance = useCareAssistance()
  const t = useTranslations("careExpenses")
  const tc = useTranslations("common")
  const locale = useLocale()
  const f = useFormat()
  const i18n = { t, locale }
  const SIN_RESPUESTA = t("voice.errors.noResponse")
  const [draftId, setDraftId] = useState(() => crypto.randomUUID())
  const [transcripcion, setTranscripcion] = useState<AssistResult | null>(null)
  const [propuesta, setPropuesta] = useState<(Propuesta & { warnings: string[] }) | null>(null)
  const [elegida, setElegida] = useState<string | null>(null)
  const [estado, setEstado] = useState<"" | "entendiendo" | "guardando">("")
  const [error, setError] = useState("")
  // El último pedido para entender: «Volver a intentar» lo comprueba antes de mandar otro (no consume cupo de más).
  const intento = useRef<{ id: string; result: AssistResult } | null>(null)
  const context = { form: kind === "gasto" ? ("expense" as const) : ("appointment" as const), draftId, revision: 0, field: "voz" }

  async function entender(result: AssistResult, comprobar = false) {
    if (!assistance) return
    setTranscripcion(result)
    setEstado("entendiendo")
    setError("")
    const enviar = (id: string) => {
      intento.current = { id, result }
      const pedido = { operationId: id, context, kind: "structure", locale: assistance.locale, text: result.text, parentId: result.operationId, consent: true }
      return assistance.request("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pedido) })
    }
    try {
      let r: Response
      try {
        const previo = comprobar && intento.current?.result === result ? intento.current.id : null
        r = previo ? await assistance.request(`?operation=${previo}`) : await enviar(crypto.randomUUID())
        // El pedido anterior nunca llegó: recién ahí se manda uno nuevo.
        if (previo && r.status === 404) r = await enviar(crypto.randomUUID())
      } catch {
        throw new Fallo(SIN_RESPUESTA)
      }
      const d = await r.json().catch(() => null)
      if (!d) throw new Fallo(SIN_RESPUESTA)
      if (!r.ok) throw new Fallo(typeof d.error === "string" ? d.error : SIN_RESPUESTA)
      const read = assistReadSchema.safeParse(d)
      if (!read.success) throw new Fallo(SIN_RESPUESTA)
      if (read.data.state === "processing") throw new Fallo(t("voice.errors.processing"))
      const q = read.data.result?.quick
      if (read.data.state !== "ready" || !q) throw new Fallo(t("voice.errors.notUnderstood"))
      const hoy = hoyLocal()
      const p: Propuesta = q.kind === "gasto" ? { kind: "gasto", ...resolverGasto(i18n, q, hoy, moneda) } : { kind: "turno", ...resolverTurno(i18n, q, hoy) }
      setElegida(null)
      setPropuesta({ ...p, warnings: read.data.result?.warnings ?? [] })
    } catch (e) {
      setError(e instanceof Fallo ? e.message : SIN_RESPUESTA)
    } finally {
      setEstado("")
    }
  }
  // La propuesta con la moneda elegida; sin elegir, `moneda` sigue en null y no se guarda.
  const gasto = propuesta?.kind === "gasto" ? { ...propuesta.data, moneda: propuesta.data.moneda ?? elegida } : null
  const data = gasto ?? propuesta?.data ?? null
  const sinMoneda = !!gasto && !gasto.moneda
  async function guardar() {
    if (!propuesta || !data || propuesta.faltan.length || sinMoneda) return
    setEstado("guardando")
    setError("")
    try {
      await onGuardar(data)
    } catch (e) {
      setError((e as Error).message)
      setEstado("")
    }
  }
  function otraVez() {
    setTranscripcion(null)
    setPropuesta(null)
    setElegida(null)
    setError("")
    intento.current = null
    setDraftId(crypto.randomUUID())
  }

  const hoy = hoyLocal()
  const titulo = kind === "gasto" ? t("voice.newExpense", { name: persona }) : t("voice.newAppointment", { name: persona })
  const filas: [string, string][] = gasto
    ? [
        [t("voice.rows.amount"), !gasto.monto ? t("voice.rows.missing") : gasto.moneda ? formatoMonto(gasto.monto, gasto.moneda) : t("voice.rows.chooseCurrency")],
        [t("voice.rows.category"), categoriaTexto(t, gasto.categoria)],
        [t("voice.rows.detail"), gasto.descripcion || "—"],
        [t("voice.rows.date"), fechaCorta(i18n, gasto.fecha, hoy)],
      ]
    : propuesta?.kind === "turno"
      ? [
          [t("voice.rows.with"), propuesta.data.medico ?? t("voice.rows.missing")],
          [t("voice.rows.day"), propuesta.data.fecha ? fechaCorta(i18n, propuesta.data.fecha, hoy) : t("voice.rows.noDate")],
          [t("voice.rows.time"), propuesta.data.hora ? horaTexto(f.locale, propuesta.data.hora) : t("voice.rows.noTime")],
        ]
      : []
  const lectura = gasto && propuesta?.kind === "gasto" ? lecturaGasto(i18n, gasto, persona, hoy, propuesta.monedas) : propuesta?.kind === "turno" ? lecturaTurno(i18n, propuesta.data, persona, hoy) : []

  return (
    <Card label="voz" /* i18n-ignore: id del título */ className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <CardTitle id="voz" icon={Mic}>
            {t("voice.title")}
          </CardTitle>
          <p className="mt-1 text-care-muted">{t("voice.intro")}</p>
        </div>
        <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={onCerrar}>
          <X className="h-5 w-5" aria-hidden="true" />
          {tc("ui.close")}
        </button>
      </div>
      {!transcripcion && (
        <>
          <p className="text-[0.9375rem]">{kind === "gasto" ? t("voice.exampleExpense") : t("voice.exampleAppointment")}</p>
          <CareDictation key={draftId} context={context} revisionKey={draftId} onUse={(r) => void entender(r)} />
        </>
      )}
      {transcripcion && (
        <p className="ml-auto w-fit max-w-[90%] rounded-2xl bg-care-purple-soft px-4 py-3 text-care-purple-ink">
          <span className="sr-only">
            {t("voice.youSaid")}{" "}
          </span>
          {transcripcion.text}
        </p>
      )}
      {estado === "entendiendo" && <p role="status">{t("voice.understanding")}</p>}
      {propuesta && (
        <div className="space-y-4">
          <p className="text-[1.0625rem] font-medium">{t("voice.understood")}</p>
          <div role="group" aria-label={titulo} className="rounded-2xl border border-care-line bg-care-surface p-4">
            <p className="cuidado-menu-label">{titulo}</p>
            <dl className="mt-2 divide-y divide-care-line">
              {filas.map(([k, val]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 py-2">
                  <dt className="text-care-muted">{k}</dt>
                  <dd className="text-right font-medium">{val}</dd>
                </div>
              ))}
            </dl>
          </div>
          {propuesta.kind === "gasto" && propuesta.monedas && (
            <div role="radiogroup" aria-labelledby="voz-moneda" aria-describedby="voz-moneda-ayuda" className="space-y-2">
              <p id="voz-moneda" className="text-[1.0625rem] font-medium">
                {t("voice.whichCurrency")}
              </p>
              <p id="voz-moneda-ayuda" className="cuidado-hint">
                {t("voice.currencyHint", { said: nombreMoneda(t, propuesta.monedas[0]), account: nombreMoneda(t, propuesta.monedas[1]) })}
              </p>
              {propuesta.monedas.map((c) => {
                const on = elegida === c
                return (
                  <label key={c} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border px-4 text-[1.0625rem] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-care-purple ${on ? "border-care-purple bg-care-purple-soft font-medium text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}>
                    <input type="radio" name={`voz-moneda-${draftId}`} value={c} checked={on} onChange={() => setElegida(c)} className="h-5 w-5 shrink-0 accent-care-purple" />
                    {t("voice.inCurrency", { currency: nombreMoneda(t, c) })}
                    {propuesta.data.monto > 0 && <span className="num ml-auto">{formatoMonto(propuesta.data.monto, c)}</span>}
                  </label>
                )
              })}
            </div>
          )}
          {[...propuesta.avisos, ...propuesta.warnings].map((w) => (
            <Note key={w}>{w}</Note>
          ))}
          <CareReader label={t("voice.listen")} sections={[{ title: titulo, lines: lectura }]} />
          {propuesta.faltan.length > 0 && (
            <p id="voz-falta" role="alert" className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem] text-care-amber-ink">
              {t("voice.missing", { missing: f.list(propuesta.faltan) })}
            </p>
          )}
          <button type="button" className="cuidado-btn min-h-14 w-full justify-center text-[1.0625rem]" disabled={estado === "guardando" || propuesta.faltan.length > 0 || sinMoneda} aria-describedby={propuesta.faltan.length ? "voz-falta" : sinMoneda ? "voz-moneda" : undefined} onClick={() => void guardar()}>
            <Check className="h-5 w-5" aria-hidden="true" />
            {estado === "guardando" ? t("voice.saving") : t("voice.save")}
          </button>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => onCorregir(propuesta.kind === "gasto" ? { ...propuesta.data, moneda: elegida ?? propuesta.data.moneda ?? propuesta.monedas?.[0] ?? moneda } : propuesta.data)}>
              <PencilLine className="h-5 w-5" aria-hidden="true" />
              {t("voice.edit")}
            </button>
            <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={otraVez}>
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              {t("voice.redictate")}
            </button>
          </div>
        </div>
      )}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem] text-care-danger-ink">
            {error}
          </p>
          {transcripcion && !propuesta && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`cuidado-btn ${btnSm}`} disabled={estado === "entendiendo"} onClick={() => void entender(transcripcion, true)}>
                {t("voice.retry")}
              </button>
              <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={otraVez}>
                <RotateCcw className="h-5 w-5" aria-hidden="true" />
                {t("voice.redictate")}
              </button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
