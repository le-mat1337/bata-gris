"use client"
import { careDateTime } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import Link from "next/link"
import { ArrowLeft, Check, Info, RefreshCw, Users, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusTag } from "@/components/ui/status-tag"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import {
  medicalDeliveriesSchema,
  deliveryReceiptSchema,
  type MedicalDeliveries,
  type MedicalDeliveryCommand,
  type Delivery,
} from "@/lib/care/deliveries"
import { useCareIO } from "@/components/care/use-care-io"
// Rótulos de esta pantalla (rework L3); el portal de cuidado conserva los suyos.
const FIELD_LABELS: Record<string, string> = {
  doctorTreatment: "Tratamiento indicado por el médico",
  recommendations: "Recomendaciones",
  alarms: "Pautas de alarma",
  followUp: "Seguimiento",
}
const FIELD_HINTS: Record<string, string> = {
  alarms: "El círculo ve las condiciones tal como están escritas.",
  followUp: "No es una reserva de turno.",
}
const longDate = (value: string) =>
  new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Tucuman", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(value),
  )
export function MedicalDeliveriesPanel({ id }: { id: string }) {
  const base = `/api/consultations/${id}/care-deliveries`
  const [data, setData] = useState<MedicalDeliveries | null>(null),
    [verified, setVerified] = useState(false),
    [retry, setRetry] = useState(0)
  const [draft, setDraft] = useState<MedicalDeliveries | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [review, setReview] = useState(false),
    [withdraw, setWithdraw] = useState<Delivery | null>(null),
    [reason, setReason] = useState("")
  const [pending, setPending] = useState<MedicalDeliveryCommand | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("")
  const generation = useRef(0),
    actor = useRef<string | null>(null)
  const denied = useCallback(() => {
    setVerified(false)
    setDraft(null)
    setReview(false)
    setWithdraw(null)
    setPending(null)
    setRetry((n) => n + 1)
  }, [])
  const io = useCareIO(base, verified, denied)
  useEffect(() => {
    let alive = true,
      controller: AbortController | undefined
    const hide = () => {
      generation.current++
      controller?.abort()
      setVerified(false)
    }
    async function load(background = false) {
      if (document.hidden) return
      const token = ++generation.current
      controller?.abort()
      controller = new AbortController()
      const c = controller,
        t = setTimeout(() => c.abort(), 8000)
      if (!background) setVerified(false)
      try {
        const r = await fetch(base, { cache: "no-store", signal: c.signal })
        if (!r.ok) throw Error()
        const d = medicalDeliveriesSchema.parse(await r.json())
        if (alive && token === generation.current) {
          if (actor.current && actor.current !== d.actorId) {
            setDraft(null)
            setSelected([])
            setPending(null)
            setReview(false)
            setWithdraw(null)
          }
          actor.current = d.actorId
          setData(d)
          setVerified(true)
        }
      } catch {
        if (alive && token === generation.current) {
          setVerified(false)
          setError("No pudimos comprobar el permiso del autor. Volvé a verificar.")
        }
      } finally {
        clearTimeout(t)
      }
    }
    const foreground = () => void load(),
      visibility = () => (document.hidden ? hide() : foreground())
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT" || (actor.current && actor.current !== s?.user.id)) {
        hide()
        setData(null)
        setDraft(null)
        setPending(null)
        setSelected([])
        setReview(false)
        setWithdraw(null)
      }
    })
    void load()
    const timer = setInterval(() => void load(true), 15000)
    for (const e of ["focus", "online", "pageshow"]) window.addEventListener(e, foreground)
    for (const e of ["offline", "pagehide"]) window.addEventListener(e, hide)
    document.addEventListener("visibilitychange", visibility)
    return () => {
      alive = false
      controller?.abort()
      clearInterval(timer)
      subscription.unsubscribe()
      for (const e of ["focus", "online", "pageshow"]) window.removeEventListener(e, foreground)
      for (const e of ["offline", "pagehide"]) window.removeEventListener(e, hide)
      document.removeEventListener("visibilitychange", visibility)
    }
  }, [base, retry])
  async function send(command: MedicalDeliveryCommand, check = false) {
    setBusy(true)
    setPending(command)
    setError("")
    setMessage("")
    try {
      let raw = await io(check ? `?operation=${command.operationId}` : "", check ? undefined : command)
      if (raw.pending) raw = await io("", command)
      const r = deliveryReceiptSchema.parse(raw)
      // Sin referencias internas a la vista (OBS-12/16): la trazabilidad queda en el servidor.
      setMessage(`${command.action === "publish" ? "Entrega confirmada" : "Retirada confirmada"}.${r.already ? " Ya estaba registrada." : ""}`)
      setPending(null)
      setDraft(null)
      setReview(false)
      setWithdraw(null)
      setSelected([])
      setRetry((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos comprobar el resultado.")
    } finally {
      setBusy(false)
    }
  }
  const active = (d: MedicalDeliveries, field: string) =>
    d.deliveries.flatMap((x) => x.items).find((i) => i.field === field && i.status.state === "available")
  const name = data?.patient.name ?? "el paciente"
  const publishedThisRevision = !!data?.deliveries.some((d) => d.revision === data.revision)
  const canPrepare = !!data && data.destination && data.closed && data.fields.length > 0 && !publishedThisRevision
  const selectedFields = draft?.fields.filter((f) => selected.includes(f.field)) ?? []
  return (
    <div className="mx-auto max-w-reading space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="space-y-3">
        <Link href={`/consultations/${id}`} className="inline-flex min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a la consulta
        </Link>
        <div className="space-y-1">
          <h1 className="text-title-sm sm:text-title">Entregar al cuidado</h1>
          {data && (
            <p className="text-body tabular-nums text-ink-muted">
              {data.patient.name} · consulta del {longDate(data.encounterAt)}
              {data.revision ? ` · versión ${data.revision}` : ""}
            </p>
          )}
        </div>
      </header>
      <details className="rounded-control border border-line bg-surface p-4 text-body-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
          <Info aria-hidden="true" className="size-4 text-brand-ink" />
          Qué recibe el círculo de cuidado
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-muted">
          <li>Solo los textos que elijas, completos y sin el resto del documento.</li>
          <li>Las opciones farmacológicas sugeridas por IA nunca se entregan.</li>
          <li>No crea horarios ni recordatorios, y no confirma que alguien lo haya leído ni permite ver el diario.</li>
          <li>Entregar es opcional; la consulta y el PDF siguen disponibles igual.</li>
        </ul>
      </details>
      {!verified && (
        <div role="alert" className="space-y-3 rounded-card border border-line bg-surface p-5">
          <p className="text-body">{error || "Comprobando permiso del autor…"}</p>
          <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
            <RefreshCw aria-hidden="true" />
            Verificar acceso
          </Button>
        </div>
      )}
      <div hidden={!verified} inert={!verified} className="space-y-6">
        {data && (
          <>
            {!data.destination && (
              <section className="space-y-2 rounded-card border border-line bg-surface p-5">
                <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-surface-muted text-ink-muted">
                  <Users className="size-5" />
                </span>
                <h2 className="text-section">{name} no tiene un círculo de cuidado habilitado</h2>
                <p className="text-body text-ink-muted">
                  Administración tiene que habilitar el acceso del paciente o de un cuidador a esta ficha. La consulta y el PDF
                  siguen disponibles.
                </p>
              </section>
            )}
            {data.destination && !data.closed && (
              <p className="rounded-control border border-caution-border bg-caution-soft p-4 text-body-sm">
                La consulta está en borrador o en corrección. Confirmá la revisión antes de preparar otra entrega. Las entregas
                anteriores se conservan.
              </p>
            )}
            {data.destination && data.closed && !data.fields.length && (
              <p className="rounded-control bg-surface-muted p-4 text-body-sm">
                Esta consulta no tiene textos para entregar: tratamiento, recomendaciones, alarmas y seguimiento están vacíos.
              </p>
            )}
            {publishedThisRevision && (
              <p className="text-body-sm text-ink-muted">
                Esta versión ya se entregó. Para cambiar los textos, corregí la consulta y entregá la versión nueva.
              </p>
            )}
            {canPrepare && !draft && (
              <section className="flex flex-wrap items-center gap-4 rounded-card border border-line bg-surface p-5 shadow-card">
                <div className="min-w-0 flex-1 space-y-1">
                  <h2 className="text-section">Círculo de cuidado de {name}</h2>
                  <p className="text-body-sm text-ink-muted">
                    Habilitado por administración. Elegí qué textos de esta consulta ven el paciente y su familia.
                  </p>
                </div>
                <Button
                  disabled={!!pending || busy}
                  onClick={() => {
                    setDraft(data)
                    setSelected([])
                    setReview(false)
                    setError("")
                  }}
                >
                  Elegir textos para entregar
                </Button>
              </section>
            )}
          </>
        )}
        {message && (
          <p role="status" className="flex items-center gap-2 rounded-control border border-ok-border bg-ok-soft p-3 text-body-sm font-semibold text-ok-ink">
            <Check aria-hidden="true" className="size-4" />
            {message}
          </p>
        )}
        {error && verified && !draft && !withdraw && (
          <p role="alert" className="rounded-control border border-danger-border bg-danger-soft p-3 text-body-sm font-medium text-danger-ink">
            {error}
          </p>
        )}
        {pending && !draft && !withdraw && (
          <Button variant="outline" disabled={busy} onClick={() => void send(pending, true)}>
            Comprobar operación pendiente
          </Button>
        )}
        {draft && (
          <section aria-labelledby="elegir-titulo" className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
            <div className="space-y-1">
              <h2 id="elegir-titulo" className="text-section">
                Elegí qué entregar
              </h2>
              <p className="text-body-sm text-ink-muted">
                Cada texto se entrega completo, tal como quedó en la versión confirmada
                {draft.confirmedAt ? ` el ${longDate(draft.confirmedAt)}` : ""}.
              </p>
            </div>
            <fieldset>
              <legend className="sr-only">Textos para entregar</legend>
              <ul className="space-y-2">
                {draft.fields.map((f) => {
                  const checked = selected.includes(f.field)
                  return (
                    <li key={f.field}>
                      <label
                        className={cn(
                          "flex cursor-pointer gap-3 rounded-control border p-4 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand",
                          checked ? "border-brand bg-brand-soft" : "border-line bg-surface",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="mt-1 size-5 shrink-0 accent-[var(--brand)]"
                          checked={checked}
                          disabled={busy || !!pending}
                          onChange={(e) => {
                            setSelected((s) => (e.target.checked ? [...s, f.field] : s.filter((x) => x !== f.field)))
                            setReview(false)
                          }}
                        />
                        <span className="min-w-0 space-y-1">
                          <span className="block text-body-sm font-semibold">{FIELD_LABELS[f.field]}</span>
                          <span className="block whitespace-pre-wrap break-words text-body-sm text-ink-muted">{f.text}</span>
                          {FIELD_HINTS[f.field] && <span className="block text-meta text-ink-muted">{FIELD_HINTS[f.field]}</span>}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!selected.length || busy || !!pending} onClick={() => setReview(true)}>
                {selected.length === 1
                  ? "Revisar y entregar 1 texto"
                  : selected.length
                    ? `Revisar y entregar ${selected.length} textos`
                    : "Revisar y entregar"}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setDraft(null)
                  setReview(false)
                }}
              >
                Cancelar
              </Button>
            </div>
          </section>
        )}
        <section aria-labelledby="entregas-titulo" className="space-y-3">
          <h2 id="entregas-titulo" className="text-section">
            {data?.deliveries.length ? "Entregas" : "Entregas anteriores"}
          </h2>
          {data?.deliveries.length === 0 && (
            <p className="text-body-sm text-ink-muted">Todavía no entregaste textos de esta consulta.</p>
          )}
          {data?.deliveries.map((d) => (
            <article key={d.id} className="space-y-3 rounded-card border border-line bg-surface p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-body font-semibold">
                    Versión {d.revision} · entregada el {careDateTime(d.publishedAt)}
                  </p>
                  <p className="text-body-sm text-ink-muted">Por {d.professional.name}</p>
                </div>
                {d.items.some((i) => i.status.state === "available") && (
                  <Button
                    variant="outline"
                    disabled={busy || !!pending}
                    onClick={() => {
                      setWithdraw(d)
                      setReason("")
                      setError("")
                    }}
                  >
                    <X aria-hidden="true" />
                    Retirar entrega
                  </Button>
                )}
              </div>
              <ul className="space-y-3">
                {d.items.map((i) => (
                  <li key={i.id} className="space-y-1 border-t border-line pt-3 first:border-t-0 first:pt-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-body-sm font-semibold">{FIELD_LABELS[i.field]}</p>
                      <StatusTag tone={i.status.state === "available" ? "success" : "neutral"}>
                        {i.status.state === "available" ? "Compartida" : i.status.state === "withdrawn" ? "Retirada" : "Reemplazada"}
                      </StatusTag>
                    </div>
                    {i.text && <p className="whitespace-pre-wrap break-words text-body-sm text-ink-muted">{i.text}</p>}
                    {i.replacesItemId && <p className="text-meta text-ink-muted">Reemplaza el texto entregado antes.</p>}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      </div>
      <Dialog
        open={verified && (review || !!withdraw)}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setReview(false)
            setWithdraw(null)
          }
        }}
      >
        <DialogContent className="flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 overflow-hidden p-0">
          <div className="border-b border-line px-5 py-4 pr-14 sm:px-6">
            <DialogTitle className="text-section leading-tight tracking-normal">
              {withdraw ? "Retirar la entrega" : selectedFields.length === 1 ? "Entregar 1 texto" : `Entregar ${selectedFields.length} textos`}
            </DialogTitle>
            <DialogDescription className="mt-1 text-body-sm text-ink-muted">
              {data?.patient.name} · {data?.patient.hospitalName}. Confirmar registra esta acción.
            </DialogDescription>
          </div>
          {/* Con textos largos el cuerpo se desplaza: enfocable para recorrerlo con teclado (WCAG 2.1.1). */}
          <div
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-6"
            tabIndex={0}
            role="region"
            aria-label={withdraw ? "Detalle del retiro" : "Textos que vas a entregar"}
          >
            {withdraw ? (
              <>
                <p className="text-body-sm">
                  Retirar evita que el círculo vuelva a incorporar estos textos y detiene lo que se organice a partir de ellos.
                  Lo que ya incorporaron se conserva.
                </p>
                <p className="text-body-sm text-ink-muted">No indica suspender un tratamiento ni recupera mensajes ya enviados.</p>
                <label className="block space-y-1.5">
                  <span className="block text-body-sm font-semibold">Motivo</span>
                  <Textarea
                    className="field-input"
                    maxLength={1000}
                    value={reason}
                    disabled={busy || !!pending}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
              </>
            ) : (
              draft && (
                <>
                  {selectedFields.map((f) => (
                    <section key={f.field} className="space-y-1 border-t border-line pt-3 first:border-t-0 first:pt-0">
                      <h3 className="text-body-sm font-semibold">{FIELD_LABELS[f.field]}</h3>
                      <p className="whitespace-pre-wrap break-words text-body-sm">{f.text}</p>
                      <p className="text-meta text-ink-muted">
                        {active(draft, f.field)
                          ? "Reemplaza el texto entregado antes y detiene lo que se organizó con él."
                          : "Se agrega como texto nuevo."}
                      </p>
                    </section>
                  ))}
                  <p className="text-body-sm text-ink-muted">
                    Siguen vigentes los textos que no elegiste:{" "}
                    {draft.deliveries
                      .flatMap((d) => d.items)
                      .filter((i) => i.status.state === "available" && !selected.includes(i.field))
                      .map((i) => FIELD_LABELS[i.field])
                      .join(", ") || "ninguno"}
                    .
                  </p>
                  <p className="rounded-control bg-surface-muted p-3 text-body-sm">
                    El círculo de {name} recibe exactamente estos textos. No se crean horarios, recordatorios ni resultados. Cada
                    versión admite una sola entrega.
                  </p>
                </>
              )
            )}
            {error && (
              <p role="alert" className="text-body-sm font-medium text-danger-ink">
                {error}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-4 sm:px-6">
            {pending ? (
              <>
                <Button variant="outline" disabled={busy} onClick={() => void send(pending, true)}>
                  Comprobar / reintentar la misma operación
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setPending(null)
                    setDraft(null)
                    setReview(false)
                    setWithdraw(null)
                    setRetry((n) => n + 1)
                  }}
                >
                  Descartar preparación y consultar estado guardado
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setReview(false)
                    setWithdraw(null)
                  }}
                >
                  Volver
                </Button>
                <Button
                  tone={withdraw ? "danger" : undefined}
                  disabled={busy || (!!withdraw && !reason.trim())}
                  onClick={() => {
                    if (withdraw)
                      void send({
                        action: "withdraw",
                        operationId: crypto.randomUUID(),
                        publicationId: withdraw.id,
                        reason,
                        reviewed: true,
                      })
                    else if (draft)
                      void send({
                        action: "publish",
                        operationId: crypto.randomUUID(),
                        revision: draft.revision!,
                        sessionVersion: draft.sessionVersion,
                        reviewed: true,
                        selection: draft.fields
                          .filter((f) => selected.includes(f.field))
                          .map((f) => ({ field: f.field, replacesItemId: active(draft, f.field)?.id ?? null })),
                      })
                  }}
                >
                  {withdraw ? <X aria-hidden="true" /> : <Check aria-hidden="true" />}
                  {withdraw ? "Retirar entrega" : "Entregar"}
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
