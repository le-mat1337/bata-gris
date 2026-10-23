"use client"
import { useCallback, useMemo, useState } from "react"
import { BarChart3, BedDouble, Building2, CalendarDays, Car, ClipboardList, Copy, FlaskConical, Mail, MessageCircle, Pencil, Pill, Plus, Receipt, Send, SlidersHorizontal, Stethoscope, Trash2, Users, Wallet, type LucideIcon } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CircleItem } from "@/lib/care/quick-items"
import { useToast } from "../proto/shell"
import { useCircleItems, type CircleItemsState } from "../proto/items"
import { usePersonalProfile, type PersonalProfileState } from "../proto/profile"
import { Card, CardTitle, Choices, Empty, ErrorBox, Note, PageHead, ScreenBody, Tag, btnSm } from "./ui"

// Gastos (mockup 21): movimientos con su próximo vencimiento escrito, edición sin borrar y volver a cargar, y
// compartir o informar con el contenido de siempre. Bata Gris no envía nada: abre la aplicación del teléfono.

type Cat = "medicacion" | "estudios" | "traslados" | "cuidado" | "consulta" | "tramites" | "otro"
const CATS: { key: Cat; label: string; icon: LucideIcon }[] = [
  { key: "medicacion", label: "Medicación", icon: Pill },
  { key: "estudios", label: "Estudios", icon: FlaskConical },
  { key: "traslados", label: "Traslados", icon: Car },
  { key: "cuidado", label: "Cuidado", icon: BedDouble },
  { key: "consulta", label: "Consulta", icon: Stethoscope },
  { key: "tramites", label: "Trámites", icon: ClipboardList },
  { key: "otro", label: "Otro", icon: Plus },
]
const cat = (k: unknown) => CATS.find((c) => c.key === k) ?? CATS[CATS.length - 1]
// GASTOS_SUGERENCIAS del prototipo.
const SUGERENCIAS: Record<Cat, string[]> = {
  medicacion: ["Farmacia", "Medicamento crónico", "Insulina", "Anticoagulante", "Oncológico", "Antibiótico", "Otro"],
  estudios: ["Análisis de sangre", "Radiografía", "Ecografía", "Tomografía", "Resonancia", "Ecocardiograma", "Otro"],
  traslados: ["Remis / taxi", "UBER", "Ambulancia", "Colectivo", "Estacionamiento", "Otro"],
  cuidado: ["Enfermera/o", "Cuidador/a profesional", "Pañales", "Silla de ruedas", "Insumos", "Otro"],
  consulta: ["Consulta clínica", "Cardiología", "Neurología", "Oncología", "Kinesiología", "Psiquiatría", "Otro"],
  tramites: ["Gestoría", "Sellado / legalización", "Certificado de discapacidad (CUD)", "Fotocopia certificada", "Timbrado / tasa", "Otro"],
  otro: ["Ortopedia", "Óptica", "Otro"],
}
const FREC = [["unico", "Único"], ["mensual", "Mensual"], ["trimestral", "Trimestral"]] as const
const fmt = (n: number) => "$" + Math.round(n).toLocaleString("es-AR")
const today = () => new Date().toLocaleDateString("en-CA")
const str = (v: unknown) => (typeof v === "string" ? v : "")
const num = (v: unknown) => (typeof v === "number" ? v : 0)
const longDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long" })

// Próximo vencimiento de un gasto que se repite (gastoSemaforo del prototipo), escrito en lugar de un color.
function vencimiento(d: Record<string, unknown>): { text: string; tone: "danger" | "amber" | "neutral" } | null {
  const dias = d.frecuencia === "mensual" ? 30 : d.frecuencia === "trimestral" ? 90 : null
  if (!dias || !d.fecha) return null
  const prox = new Date(str(d.fecha) + "T12:00:00")
  prox.setDate(prox.getDate() + dias)
  const key = prox.toLocaleDateString("en-CA")
  const diff = Math.round((Date.parse(key + "T12:00:00") - Date.parse(today() + "T12:00:00")) / 86400000)
  if (diff < 0) return { text: "Vencido", tone: "danger" }
  if (diff === 0) return { text: "Vence hoy", tone: "danger" }
  if (diff <= 5) return { text: `Vence en ${diff} día${diff > 1 ? "s" : ""}`, tone: "amber" }
  return { text: `Próximo: ${longDay(key)}`, tone: "neutral" }
}

// Gastos propios del contexto «Yo» sin círculo: viven en el perfil privado.
function useOwnGastos(profile: PersonalProfileState): CircleItemsState {
  const items = useMemo<CircleItem[] | null>(
    () => (profile.data ? (profile.data.gastosPropios ?? []).map((g) => ({ id: g.id, kind: "gasto" as const, data: g, version: 1, creator: { id: g.id, name: "", at: g.fecha }, updater: { id: g.id, name: "", at: g.fecha } })) : null),
    [profile.data],
  )
  const write = useCallback(
    async (item: CircleItem | null, data: Record<string, unknown> | null, remove = false) => {
      const list = profile.data?.gastosPropios ?? []
      const id = item?.id ?? crypto.randomUUID()
      const entry = { ...(data as Record<string, unknown>), id } as NonNullable<typeof profile.data>["gastosPropios"] extends (infer T)[] | undefined ? T : never
      await profile.save({ gastosPropios: remove ? list.filter((g) => g.id !== id) : item ? list.map((g) => (g.id === id ? entry : g)) : [...list, entry] })
    },
    [profile],
  )
  return { items, error: profile.error, reload: profile.reload, write }
}

function GastoForm({ state, item, onDone }: { state: CircleItemsState; item?: CircleItem; onDone: () => void }) {
  const toast = useToast()
  const d = item?.data ?? {}
  const [c, setC] = useState<Cat | null>((d.categoria as Cat) ?? null)
  const [monto, setMonto] = useState(item ? String(num(d.monto)) : "")
  const [frec, setFrec] = useState<string>(str(d.frecuencia) || "unico")
  const [desc, setDesc] = useState(str(d.descripcion))
  const [tel, setTel] = useState(str(d.telefono))
  const [nota, setNota] = useState(str(d.nota))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [remove, setRemove] = useState(false)
  async function save() {
    const m = Number(monto.replace(/\./g, "").replace(",", "."))
    if (!c) return setError("Elegí la categoría.")
    if (!monto || !Number.isFinite(m) || m < 0) return setError("Escribí el monto.")
    setBusy(true)
    try {
      // La fecha del movimiento es la de su carga; corregir no la cambia.
      await state.write(item ?? null, { categoria: c, monto: m, frecuencia: frec, descripcion: desc.trim(), telefono: tel.trim(), nota: nota.trim(), fecha: item ? str(d.fecha) || today() : today() })
      toast(item ? "Gasto corregido" : "Gasto guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function quitar() {
    if (!item) return
    setBusy(true)
    try {
      await state.write(item, null, true)
      toast("Gasto quitado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const field = (id: string, label: string, value: string, set: (v: string) => void, opts: { type?: string; max?: number; placeholder?: string } = {}) => (
    <div>
      <label className="cuidado-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="cuidado-field" type={opts.type ?? "text"} maxLength={opts.max} placeholder={opts.placeholder} value={value} onChange={(e) => set(e.target.value)} />
    </div>
  )
  return (
    <Card>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Choices legend="Categoría" name="g-cat" options={CATS.map((x) => [x.key, x.label] as const)} icons={Object.fromEntries(CATS.map((x) => [x.key, x.icon]))} value={c} allowNone={false} onChange={(v) => setC(v as Cat)} />
        <div>
          <label className="cuidado-label" htmlFor="g-monto">
            Monto
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[1.125rem] text-care-muted" aria-hidden="true">
              $
            </span>
            <input id="g-monto" className="cuidado-field num" inputMode="decimal" style={{ maxWidth: "12rem" }} aria-describedby="g-monto-ayuda" placeholder="0" value={monto} onChange={(e) => setMonto(e.target.value)} />
          </div>
          <p id="g-monto-ayuda" className="cuidado-hint mt-1.5">
            En pesos, sin puntos.
          </p>
        </div>
        <Choices legend="¿Se repite?" name="g-frec" options={FREC} value={frec} allowNone={false} onChange={(v) => setFrec(v ?? "unico")} />
        {c && <Choices legend="Sugerencias" name="g-sug" options={SUGERENCIAS[c].map((s) => [s, s] as const)} value={SUGERENCIAS[c].includes(desc) ? desc : null} onChange={(v) => setDesc(!v || v === "Otro" ? "" : v)} />}
        {field("g-d", "Descripción", desc, setDesc, { max: 300, placeholder: "ej: Farmacia del barrio, análisis…" })}
        {field("g-tel", "Teléfono del lugar (opcional)", tel, setTel, { type: "tel", max: 60, placeholder: "ej: 11 4567-8900" })}
        {field("g-nota", "Nota para compartir con la familia (opcional)", nota, setNota, { max: 500, placeholder: "ej: lo pidió el cardiólogo, es el genérico…" })}
        {error && (
          <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button className="cuidado-btn sm:flex-1" disabled={busy}>
            {busy ? "Guardando…" : item ? "Guardar cambios" : "Guardar gasto"}
          </button>
          <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={onDone}>
            Cancelar
          </button>
        </div>
        {item &&
          (remove ? (
            <div role="group" aria-label="Quitar gasto" className="space-y-3 rounded-2xl border border-care-line p-4">
              <p className="font-medium">¿Quitar «{str(d.descripcion) || "este gasto"}»?</p>
              <p className="text-[0.9375rem] text-care-muted">Se quita de la lista y del resumen.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`cuidado-btn-outline ${btnSm} !text-care-danger-ink`} disabled={busy} onClick={() => void quitar()}>
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                  Sí, quitar
                </button>
                <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={busy} onClick={() => setRemove(false)}>
                  No
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={`cuidado-btn-ghost ${btnSm} -ml-3 !text-care-danger-ink`} disabled={busy} onClick={() => setRemove(true)}>
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              Quitar este gasto
            </button>
          ))}
      </form>
    </Card>
  )
}

function Compartir({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const compartir = profile.data?.compartirGastos ?? null
  const [cfg, setCfg] = useState(false)
  const [cg, setCg] = useState({ nombre: "", telefono: "", frecuencia: "mensual" as "mensual" | "semanal" | "unico" })
  return (
    <Card label="g-comp" className="space-y-3">
      <CardTitle id="g-comp" icon={Users}>
        ¿Compartir gastos con alguien?
      </CardTitle>
      {cfg ? (
        <form
          id="compartir-gastos-form"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            profile
              .save({ compartirGastos: cg })
              .then(() => {
                setCfg(false)
                toast("Guardado. Te queda listo para enviar el resumen.")
              })
              .catch((err) => toast((err as Error).message, "error"))
          }}
        >
          <div>
            <label className="cuidado-label" htmlFor="cg-nombre">
              Nombre
            </label>
            <input id="cg-nombre" className="cuidado-field" maxLength={120} placeholder="ej: Hermana Paula" value={cg.nombre} onChange={(e) => setCg((x) => ({ ...x, nombre: e.target.value }))} />
          </div>
          <div>
            <label className="cuidado-label" htmlFor="cg-tel">
              WhatsApp
            </label>
            <input id="cg-tel" className="cuidado-field" type="tel" maxLength={60} placeholder="ej: 11 4567-8900" value={cg.telefono} onChange={(e) => setCg((x) => ({ ...x, telefono: e.target.value }))} />
          </div>
          <Choices legend="¿Con qué frecuencia querés compartirlo?" name="cg-frec" options={[["mensual", "Mensual"], ["semanal", "Semanal"], ["unico", "Único"]]} value={cg.frecuencia} allowNone={false} onChange={(v) => setCg((x) => ({ ...x, frecuencia: (v ?? "mensual") as typeof x.frecuencia }))} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="cuidado-btn sm:flex-1">Guardar</button>
            <button type="button" className="cuidado-btn-outline" onClick={() => setCfg(false)}>
              Cancelar
            </button>
          </div>
          <Note>Se guarda en tu cuenta. «Enviar resumen ahora» abre WhatsApp con el texto listo; Bata Gris no lo envía por vos.</Note>
        </form>
      ) : compartir ? (
        <>
          <div>
            <p className="font-medium">
              {compartir.nombre || "Contacto"} · {compartir.frecuencia}
            </p>
            {compartir.telefono && <p className="text-[0.875rem] text-care-muted">WhatsApp {compartir.telefono}</p>}
          </div>
          <div className="flex flex-wrap gap-2" data-compartir="">
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => { setCg(compartir); setCfg(true) }}>
              <Pencil className="h-5 w-5" aria-hidden="true" />
              Editar
            </button>
            <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={() => profile.save({ compartirGastos: null }).then(() => toast("Contacto quitado"))}>
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              Quitar contacto
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-care-muted">Elegí con quién y con qué frecuencia querés enviar el resumen.</p>
          <button type="button" id="btn-compartir-gastos" className={`cuidado-btn-outline ${btnSm}`} onClick={() => { setCg({ nombre: "", telefono: "", frecuencia: "mensual" }); setCfg(true) }}>
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            Configurar
          </button>
        </>
      )}
    </Card>
  )
}

const PERIODOS = [["mes", "Este mes"], ["tres", "Últimos 3 meses"], ["todo", "Todo"]] as const

/* Gastos de una persona o, sin persona, los tuyos (renderGastos del prototipo). */
export function GastosScreen({ patient }: { patient: CarePatientSummary | null }) {
  const toast = useToast()
  const profile = usePersonalProfile(true)
  const circle = useCircleItems(patient, "gasto", true)
  const own = useOwnGastos(profile)
  const state = patient ? circle : own
  const [form, setForm] = useState<CircleItem | "nuevo" | null>(null)
  const [periodo, setPeriodo] = useState<string>("tres")
  const [now] = useState(() => Date.now())
  const yo = !patient || patient.role === "patient"
  const items = state.items ?? []
  const total = items.reduce((a, i) => a + num(i.data.monto), 0)
  const quien = yo ? "vos" : (patient?.name ?? "")
  const compartir = profile.data?.compartirGastos ?? null
  const desde = periodo === "mes" ? today().slice(0, 8) + "01" : periodo === "tres" ? new Date(now - 92 * 86400000).toLocaleDateString("en-CA") : ""
  const shown = [...items].filter((i) => !desde || str(i.data.fecha) >= desde).sort((a, b) => str(b.data.fecha).localeCompare(str(a.data.fecha)))
  const porCat = CATS.map((c) => [c, shown.filter((i) => i.data.categoria === c.key).reduce((a, i) => a + num(i.data.monto), 0)] as const)
  const resumen = () =>
    [
      `*Resumen de gastos · ${quien}*`,
      new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }),
      "",
      ...items.map((i) => `• ${str(i.data.descripcion) || "Gasto"} — ${cat(i.data.categoria).label.toLowerCase()} — ${fmt(num(i.data.monto))}${i.data.nota ? ` (${str(i.data.nota)})` : ""}`),
      "",
      `*Total: ${fmt(total)}*`,
      "Preparado con Bata Gris",
    ].join("\n")
  const guard = (fn: () => void) => () => (items.length ? fn() : toast("Todavía no cargaste gastos para informar", "info"))
  const wa = guard(() => window.open(`https://wa.me/${(compartir?.telefono ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(resumen())}`, "_blank", "noopener"))
  const mail = guard(() => window.location.assign(`mailto:?subject=${encodeURIComponent("Resumen de gastos médicos · Bata Gris")}&body=${encodeURIComponent(resumen().replace(/\*/g, ""))}`))
  const copy = guard(() =>
    navigator.clipboard
      ?.writeText(resumen().replace(/\*/g, ""))
      .then(() => toast("Resumen copiado. Podés pegarlo en cualquier chat, mail o documento."))
      .catch(() => toast("No pudimos copiar el resumen", "error")),
  )
  const os = guard(() =>
    window.location.assign(
      `mailto:?subject=${encodeURIComponent("Resumen de gastos médicos para reintegro · Bata Gris")}&body=${encodeURIComponent(`Estimados,\n\nAdjunto el detalle de gastos médicos del período para gestión de reintegro.\n\n${resumen().replace(/\*/g, "")}\n\nQuedo a disposición ante cualquier consulta.\nSaludos.`)}`,
    ),
  )
  const sub = (
    <>
      <span id="gastos-total-disp" className="num font-medium text-care-ink">
        {fmt(total)}
      </span>
      {total > 0 ? ` en total · ${quien} · ${items.length} movimiento${items.length > 1 ? "s" : ""}` : ` · ${patient ? patient.name : "vos"} · sin gastos cargados todavía`}
    </>
  )
  if (form)
    return (
      <ScreenBody>
        <PageHead title={form === "nuevo" ? "Nuevo gasto" : "Editar gasto"} sub={patient ? `Gastos de ${patient.name}` : "Tus gastos"} />
        <GastoForm state={state} item={form === "nuevo" ? undefined : form} onDone={() => setForm(null)} />
      </ScreenBody>
    )
  const informar = (
    <Card label="g-inf" className="space-y-3">
      <CardTitle id="g-inf" icon={Send}>
        Informar o comunicar gastos
      </CardTitle>
      <p className="text-[0.9375rem] text-care-muted">Mandá el resumen a quien necesites — familiar, obra social o para tu propio registro</p>
      <ul className="space-y-2">
        {(
          [
            [MessageCircle, "Enviar resumen por WhatsApp", wa],
            [Mail, "Enviar resumen por mail", mail],
            [Copy, "Copiar resumen para pegar en cualquier lado", copy],
            [Building2, "Informar a obra social / prepaga", os],
          ] as const
        ).map(([Icon, t, fn]) => (
          <li key={t}>
            <button type="button" className="cuidado-btn-outline w-full justify-start text-left" onClick={fn}>
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
  return (
    <ScreenBody wide>
      <PageHead
        title="Gastos"
        sub={sub}
        actions={
          <button type="button" className="cuidado-btn" onClick={() => setForm("nuevo")}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            Agregar gasto
          </button>
        }
      />
      {state.error && <ErrorBox onRetry={() => void state.reload()}>{state.error}</ErrorBox>}
      {!state.items && !state.error && <div className="cuidado-skel h-40" aria-hidden="true" />}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">
          {state.items && items.length === 0 && (
            <Card>
              <div className="space-y-3 text-center">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-care-purple-soft text-care-purple-ink">
                  <Wallet className="h-6 w-6" aria-hidden="true" />
                </span>
                <h2 className="text-[1.125rem] font-medium">{patient ? `Todavía no cargaste gastos de ${patient.name.split(" ")[0]}` : "Todavía no cargaste gastos"}</h2>
                <p className="text-care-muted">Farmacia, estudios, traslados, cuidado: cargalos acá para tener el total y poder compartirlo.</p>
                <button type="button" className="cuidado-btn mx-auto" onClick={() => setForm("nuevo")}>
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  Agregar el primer gasto
                </button>
              </div>
            </Card>
          )}
          {items.length > 0 && (
            <>
              <Choices legend="Mostrar" name="g-periodo" options={PERIODOS} value={periodo} allowNone={false} onChange={(v) => setPeriodo(v ?? "tres")} />
              <Card label="g-movs">
                <CardTitle id="g-movs" icon={Receipt} extra={<span className="cuidado-tag bg-care-bg2 text-care-ink">{fmt(shown.reduce((a, i) => a + num(i.data.monto), 0))}</span>}>
                  Movimientos
                </CardTitle>
                {shown.length === 0 ? (
                  <Empty>No hay gastos en este período.</Empty>
                ) : (
                  <ul className="mt-1 divide-y divide-care-line" id="gastos-card-movs">
                    {shown.map((i) => {
                      const c = cat(i.data.categoria)
                      const v = vencimiento(i.data)
                      const frecuencia = i.data.frecuencia === "mensual" ? "se repite cada mes" : i.data.frecuencia === "trimestral" ? "se repite cada tres meses" : "único"
                      return (
                        <li key={i.id} className="flex items-start gap-3 py-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-care-bg2" aria-hidden="true">
                            <c.icon className="h-5 w-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="care-literal block font-medium">{str(i.data.descripcion) || "Gasto"}</span>
                            <span className="block text-[0.875rem] text-care-muted">
                              {c.label} · {longDay(str(i.data.fecha))} · {frecuencia}
                              {i.data.nota ? ` · ${str(i.data.nota)}` : ""}
                            </span>
                            {v && (
                              <span className="mt-1 block">
                                <Tag tone={v.tone} icon={CalendarDays}>
                                  {v.text}
                                </Tag>
                              </span>
                            )}
                          </span>
                          <span className="flex flex-col items-end gap-1">
                            <span className="num font-medium">{fmt(num(i.data.monto))}</span>
                            <button type="button" className="cuidado-btn-ghost text-[0.9375rem]" aria-label={`Editar ${str(i.data.descripcion) || "gasto"}`} onClick={() => setForm(i)}>
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                              Editar
                            </button>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Card>
              <Card label="g-cats">
                <CardTitle id="g-cats" icon={BarChart3}>
                  Por categoría
                </CardTitle>
                <ul className="mt-2 divide-y divide-care-line">
                  {porCat
                    .filter(([, v]) => v > 0)
                    .map(([c, v]) => (
                      <li key={c.key} className="flex items-center gap-3 py-2">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-care-bg2" aria-hidden="true">
                          <c.icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">{c.label}</span>
                        <span className="num font-medium" id={`gtile-${c.key}`}>
                          {fmt(v)}
                        </span>
                      </li>
                    ))}
                </ul>
                {porCat.some(([, v]) => v === 0) && (
                  <p className="mt-2 text-[0.875rem] text-care-muted">
                    Sin gastos en{" "}
                    {porCat
                      .filter(([, v]) => v === 0)
                      .map(([c]) => c.label.toLowerCase())
                      .join(", ")
                      .replace(/, ([^,]*)$/, " ni $1")}
                    .
                  </p>
                )}
              </Card>
            </>
          )}
        </div>
        <div className="min-w-0 space-y-5">
          <Compartir profile={profile} />
          {compartir && (
            <button type="button" className="cuidado-btn w-full" onClick={wa}>
              <Send className="h-5 w-5" aria-hidden="true" />
              Enviar resumen ahora
            </button>
          )}
          {informar}
        </div>
      </div>
    </ScreenBody>
  )
}
