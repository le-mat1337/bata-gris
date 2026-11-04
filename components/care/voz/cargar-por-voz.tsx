"use client"
import { useState } from "react"
import { Check, Mic, PencilLine, RotateCcw, X } from "lucide-react"
import { assistReadSchema, type AssistResult } from "@/lib/care/assistance"
import { CAT_LABEL } from "@/lib/care/expenses"
import { fechaCorta, lecturaGasto, lecturaTurno, montoTexto, resolverGasto, resolverTurno, type GastoData, type TurnoData } from "@/lib/care/voz"
import { useCareAssistance } from "../assistance-provider"
import { CareDictation } from "../care-dictation"
import { CareReader } from "../care-reader"
import { Card, CardTitle, Note, btnSm } from "../sections/ui"

// C3 (minuta UX del 29/10, ADR-039): «Cargar por voz» de un gasto o un turno. Reusa el dictado de CU-05 (grabar, enviar,
// revisar la transcripción) y pide a la asistencia que entienda los campos. Muestra y lee lo entendido; guardar es
// siempre un toque en «Sí, guardar». Una frase dentro del dictado nunca guarda nada.

type Kind = "gasto" | "turno"
type Propuesta = { kind: "gasto"; data: GastoData; faltan: string[]; avisos: string[] } | { kind: "turno"; data: TurnoData; faltan: string[]; avisos: string[] }
const hoyLocal = () => new Date().toLocaleDateString("en-CA")

export function CargarPorVoz({ kind, persona, onGuardar, onCorregir, onCerrar }: { kind: Kind; persona: string; onGuardar: (data: GastoData | TurnoData) => Promise<void>; onCorregir: (data: GastoData | TurnoData) => void; onCerrar: () => void }) {
  const assistance = useCareAssistance()
  const [draftId, setDraftId] = useState(() => crypto.randomUUID())
  const [transcripcion, setTranscripcion] = useState<AssistResult | null>(null)
  const [propuesta, setPropuesta] = useState<(Propuesta & { warnings: string[] }) | null>(null)
  const [estado, setEstado] = useState<"" | "entendiendo" | "guardando">("")
  const [error, setError] = useState("")
  const context = { form: kind === "gasto" ? ("expense" as const) : ("appointment" as const), draftId, revision: 0, field: "voz" }

  async function entender(result: AssistResult) {
    if (!assistance) return
    setTranscripcion(result)
    setEstado("entendiendo")
    setError("")
    try {
      const pedido = { operationId: crypto.randomUUID(), context, kind: "structure", locale: assistance.locale, text: result.text, parentId: result.operationId, consent: true }
      const r = await assistance.request("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pedido) })
      const d = await r.json()
      if (!r.ok) throw Error(d.error || "No pudimos entender el dictado.")
      const read = assistReadSchema.parse(d)
      const q = read.result?.quick
      if (read.state !== "ready" || !q) throw Error("No pudimos entender el dictado. Probá de nuevo o cargalo a mano.")
      const hoy = hoyLocal()
      const p: Propuesta = q.kind === "gasto" ? { kind: "gasto", ...resolverGasto(q, hoy) } : { kind: "turno", ...resolverTurno(q, hoy) }
      setPropuesta({ ...p, warnings: read.result?.warnings ?? [] })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEstado("")
    }
  }
  async function guardar() {
    if (!propuesta || propuesta.faltan.length) return
    setEstado("guardando")
    setError("")
    try {
      await onGuardar(propuesta.data)
    } catch (e) {
      setError((e as Error).message)
      setEstado("")
    }
  }
  function otraVez() {
    setTranscripcion(null)
    setPropuesta(null)
    setError("")
    setDraftId(crypto.randomUUID())
  }

  const hoy = hoyLocal()
  const titulo = `${kind === "gasto" ? "Nuevo gasto" : "Nuevo turno"} · ${persona}`
  const filas: [string, string][] = !propuesta
    ? []
    : propuesta.kind === "gasto"
      ? [["Monto", propuesta.data.monto ? montoTexto(propuesta.data.monto) : "Falta"], ["Categoría", CAT_LABEL[propuesta.data.categoria] ?? propuesta.data.categoria], ["Detalle", propuesta.data.descripcion || "—"], ["Fecha", fechaCorta(propuesta.data.fecha, hoy)]]
      : [["Con", propuesta.data.medico ?? "Falta"], ["Día", propuesta.data.fecha ? fechaCorta(propuesta.data.fecha, hoy) : "Sin fecha"], ["Hora", propuesta.data.hora ?? "Sin hora"]]
  const lectura = !propuesta ? [] : propuesta.kind === "gasto" ? lecturaGasto(propuesta.data, persona, hoy) : lecturaTurno(propuesta.data, persona, hoy)

  return (
    <Card label="voz" className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <CardTitle id="voz" icon={Mic}>
            Cargar por voz
          </CardTitle>
          <p className="mt-1 text-care-muted">Hablá, yo lo anoto.</p>
        </div>
        <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={onCerrar}>
          <X className="h-5 w-5" aria-hidden="true" />
          Cerrar
        </button>
      </div>
      {!transcripcion && (
        <>
          <p className="text-[0.9375rem]">{kind === "gasto" ? "Por ejemplo: «Gasté cinco mil pesos en la farmacia»." : "Por ejemplo: «Turno con la cardióloga el lunes a las diez»."}</p>
          <CareDictation key={draftId} context={context} revisionKey={draftId} onUse={(r) => void entender(r)} />
        </>
      )}
      {transcripcion && (
        <p className="ml-auto w-fit max-w-[90%] rounded-2xl bg-care-purple-soft px-4 py-3 text-care-purple-ink">
          <span className="sr-only">Dijiste: </span>
          {transcripcion.text}
        </p>
      )}
      {estado === "entendiendo" && <p role="status">Entendiendo lo que dijiste…</p>}
      {propuesta && (
        <div className="space-y-4">
          <p className="text-[1.0625rem] font-medium">Entendí esto. ¿Lo guardo?</p>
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
          {[...propuesta.avisos, ...propuesta.warnings].map((w) => (
            <Note key={w}>{w}</Note>
          ))}
          <CareReader label="Escuchar lo que entendí" sections={[{ title: titulo, lines: lectura }]} />
          {propuesta.faltan.length > 0 && (
            <p id="voz-falta" role="alert" className="rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem] text-care-amber-ink">
              Para guardar falta {propuesta.faltan.join(" y ")}. Tocá «Corregir».
            </p>
          )}
          <button type="button" className="cuidado-btn min-h-14 w-full justify-center text-[1.0625rem]" disabled={estado === "guardando" || propuesta.faltan.length > 0} aria-describedby={propuesta.faltan.length ? "voz-falta" : undefined} onClick={() => void guardar()}>
            <Check className="h-5 w-5" aria-hidden="true" />
            {estado === "guardando" ? "Guardando…" : "Sí, guardar"}
          </button>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => onCorregir(propuesta.data)}>
              <PencilLine className="h-5 w-5" aria-hidden="true" />
              Corregir
            </button>
            <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={otraVez}>
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              Volver a dictar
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
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={otraVez}>
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              Volver a dictar
            </button>
          )}
        </div>
      )}
    </Card>
  )
}
