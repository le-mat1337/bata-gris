"use client"
import { careDateTime, sentence } from "@/lib/care/datetime"
import { useCallback, useEffect, useRef, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import {
  medicalDeliveriesSchema,
  deliveryReceiptSchema,
  deliveryLabels,
  type MedicalDeliveries,
  type MedicalDeliveryCommand,
  type Delivery,
} from "@/lib/care/deliveries"
import { useCareIO } from "@/components/care/use-care-io"
const dateLabel = (value: string | null) => (value ? careDateTime(value) : "No informada")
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
      setMessage(
        `${command.action === "publish" ? "Publicación confirmada" : "Retirada confirmada"}. Referencia: ${r.publicationId}${r.already ? " · operación ya registrada" : ""}.`,
      )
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
  const button = "min-h-11 rounded-md border px-4 py-2"
  return (
    <section className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <a href={`/consultations/${id}`} className="underline">
        ← Volver a la consulta
      </a>
      <h1 className="text-2xl font-semibold">Entrega al paciente y su cuidado</h1>
      <p className="text-sm text-muted-foreground">
        Publicar es opcional. Comparte solamente los textos seleccionados con el círculo habilitado. No
        acredita lectura ni permite consultar el diario.
      </p>
      {!verified && (
        <div role="alert">
          <p>{error || "Comprobando permiso del autor…"}</p>
          <Button onClick={() => setRetry((n) => n + 1)}>Verificar acceso</Button>
        </div>
      )}
      <div hidden={!verified} inert={!verified} className="space-y-5">
        {data && (
          <>
            <h2 className="text-xl font-semibold">{data.patient.name}</h2>
            <p>
              {data.patient.hospitalName} · revisión confirmada {data.revision ?? "no disponible"}
            </p>
            {!data.destination && (
              <p className="rounded-lg border p-4">
                Sin círculo habilitado. Administración debe habilitar un acceso de paciente o cuidador a esta
                ficha. La consulta y el PDF siguen disponibles.
              </p>
            )}
            {!data.closed && (
              <p>
                Consulta en borrador o corrección abierta. Confirmá la revisión antes de preparar otra
                entrega. Las publicaciones anteriores se conservan.
              </p>
            )}
            {data.closed && !data.fields.length && (
              <p>Sin contenido publicable en tratamiento, recomendaciones, alarmas o seguimiento.</p>
            )}
            {data.deliveries.some((d) => d.revision === data.revision) ? (
              <p>
                Esta revisión ya fue publicada. Para cambiar la selección, corregí y confirmá una nueva
                revisión clínica.
              </p>
            ) : (
              <Button
                disabled={!data.destination || !data.closed || !data.fields.length || !!pending || busy}
                onClick={() => {
                  setDraft(data)
                  setSelected([])
                  setReview(false)
                  setError("")
                }}
              >
                Preparar entrega
              </Button>
            )}
          </>
        )}
        {message && (
          <p role="status" className="rounded-lg border bg-green-50 p-3 text-green-950 break-words">
            {message}
          </p>
        )}
        {error && !draft && !withdraw && <p role="alert">{error}</p>}
        {pending && !draft && !withdraw && (
          <Button disabled={busy} onClick={() => void send(pending, true)}>
            Comprobar operación pendiente
          </Button>
        )}
        {draft && (
          <section className="space-y-4 rounded-xl border bg-white p-4">
            <h2 className="font-semibold">Seleccionar contenido · revisión {draft.revision}</h2>
            <p className="text-sm">
              Confirmada {sentence(dateLabel(draft.confirmedAt))} Cada campo se comparte completo, hasta
              12.000 caracteres. Las opciones farmacológicas de IA y el resto del documento quedan excluidos.
            </p>
            {draft.fields.map((f) => (
              <label key={f.field} className="block rounded-lg border p-3">
                <span className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selected.includes(f.field)}
                    disabled={busy || !!pending}
                    onChange={(e) => {
                      setSelected((s) =>
                        e.target.checked ? [...s, f.field] : s.filter((x) => x !== f.field),
                      )
                      setReview(false)
                    }}
                  />
                  {deliveryLabels[f.field]}
                </span>
                <span className="block whitespace-pre-wrap break-words text-sm">{f.text}</span>
              </label>
            ))}
            <Button disabled={!selected.length || busy || !!pending} onClick={() => setReview(true)}>
              Revisar selección para publicar
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setDraft(null)
                setReview(false)
              }}
            >
              Cerrar preparación
            </Button>
          </section>
        )}
        <h2 className="text-xl font-semibold">Publicaciones persistidas</h2>
        {data?.deliveries.length === 0 && <p>Sin publicaciones.</p>}
        {data?.deliveries.map((d) => (
          <details key={d.id} className="rounded-xl border bg-white p-4">
            <summary className="min-h-11 cursor-pointer">
              Revisión {d.revision} · {d.professional.name} · publicada {careDateTime(d.publishedAt)}
            </summary>
            <p className="text-sm break-words">
              Referencia {d.id} · confirmación {dateLabel(d.confirmedAt)}
            </p>
            {d.items.map((i) => (
              <section key={i.id} className="my-3">
                <h3 className="font-semibold">
                  {deliveryLabels[i.field]} ·{" "}
                  {i.status.state === "available"
                    ? "Compartida"
                    : i.status.state === "withdrawn"
                      ? "Retirada"
                      : "Reemplazada"}
                </h3>
                <p className="whitespace-pre-wrap break-words text-sm">{i.text}</p>
                {i.replacesItemId && (
                  <p className="text-sm break-words">Reemplaza el elemento {i.replacesItemId}</p>
                )}
              </section>
            ))}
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
                Retirar publicación
              </Button>
            )}
          </details>
        ))}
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
        <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
          <DialogTitle>{withdraw ? "Retirar publicación" : "Publicar selección revisada"}</DialogTitle>
          <DialogDescription>
            {data?.patient.name} · {data?.patient.hospitalName}. Confirmar registra esta acción.
          </DialogDescription>
          {withdraw ? (
            <>
              <p>
                Retirar bloquea nuevas incorporaciones y detiene automatizaciones de estas fuentes. Conserva
                lo ya incorporado y los resultados. No indica suspender un tratamiento ni recupera mensajes en
                tránsito.
              </p>
              <label>
                Motivo de retirada
                <textarea
                  className="mt-2 w-full rounded border p-2"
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
                <p>
                  Revisión {draft.revision} · confirmación {dateLabel(draft.confirmedAt)}
                </p>
                {draft.fields
                  .filter((f) => selected.includes(f.field))
                  .map((f) => (
                    <section key={f.field}>
                      <h3 className="font-semibold">{deliveryLabels[f.field]}</h3>
                      <p className="whitespace-pre-wrap break-words text-sm">{f.text}</p>
                      <p className="text-sm">
                        {active(draft, f.field)
                          ? `Reemplaza explícitamente el elemento ${active(draft, f.field)!.id}. Detiene su organización y exige revisar otra.`
                          : "Agrega un nuevo elemento."}
                      </p>
                    </section>
                  ))}
                <p className="text-sm">
                  Siguen vigentes los elementos omitidos:{" "}
                  {draft.deliveries
                    .flatMap((d) => d.items)
                    .filter((i) => i.status.state === "available" && !selected.includes(i.field))
                    .map((i) => deliveryLabels[i.field])
                    .join(", ") || "ninguno"}
                  .
                </p>
                <p className="text-sm">
                  El círculo recibirá exactamente estos textos. No se crean horarios, recordatorios ni
                  resultados. Esta revisión admite una sola selección publicada.
                </p>
              </>
            )
          )}
          {error && (
            <p role="alert" className="text-red-800">
              {error}
            </p>
          )}
          {pending ? (
            <>
              <button className={button} disabled={busy} onClick={() => void send(pending, true)}>
                Comprobar / reintentar la misma operación
              </button>
              <button
                className={button}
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
              </button>
            </>
          ) : (
            <Button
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
              {withdraw ? "Confirmar retirada" : "Confirmar publicación"}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
