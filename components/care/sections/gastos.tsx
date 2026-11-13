"use client"
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { BarChart3, BedDouble, Building2, CalendarDays, Car, ClipboardList, Copy, FlaskConical, Mail, MessageCircle, Mic, Pencil, Pill, Plus, Receipt, Send, Stethoscope, Trash2, UserPlus, Users, Wallet, type LucideIcon } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CircleItem } from "@/lib/care/quick-items"
import { contactosGastos, enPeriodo, periodoTexto, resumenGastos, whatsappGastos, type Categoria, type ContactoGastos, type Periodo } from "@/lib/care/expenses"
import { MONEDAS, formatoMonto, leerMonto, monedaDe, monedaDeGasto, nombreMoneda, separadorDecimal, textoTotales, totalesPorMoneda } from "@/lib/care/monedas"
import { useFormat } from "@/lib/i18n/use-format"
import type { Translator } from "@/lib/i18n/types"
import type { Messages } from "@/messages"
import { useToast } from "../proto/shell"
import { useCircleItems, type CircleItemsState } from "../proto/items"
import { usePersonalProfile, type PersonalProfileState } from "../proto/profile"
import { Card, CardTitle, Choices, Empty, ErrorBox, Note, PageHead, ScreenBody, Tag, btnSm } from "./ui"
import { CargarPorVoz } from "../voz/cargar-por-voz"
import { firstName } from "../proto/people"

// Gastos (mockup 21): movimientos con su próximo vencimiento escrito, edición sin borrar y volver a cargar, y
// compartir o informar con el contenido de siempre. Bata Gris no envía nada: abre la aplicación del teléfono.

// Categorías guardadas (códigos de lib/care/expenses); la etiqueta es careExpenses.categories.<código>.
type Cat = Categoria
const CATS: { key: Cat; icon: LucideIcon }[] = [
  { key: "medicacion", icon: Pill },
  { key: "estudios", icon: FlaskConical },
  { key: "traslados", icon: Car },
  { key: "cuidado", icon: BedDouble },
  { key: "consulta", icon: Stethoscope },
  { key: "tramites", icon: ClipboardList },
  { key: "otro", icon: Plus },
]
const cat = (k: unknown) => CATS.find((c) => c.key === k) ?? CATS[CATS.length - 1]
// GASTOS_SUGERENCIAS del prototipo: completan la descripción (texto libre) en el idioma de la persona.
type Sugerencia = keyof Messages["careExpenses"]["suggestions"]
const SUGERENCIAS: Record<Cat, Sugerencia[]> = {
  medicacion: ["pharmacy", "chronicMedication", "insulin", "anticoagulant", "cancerMedication", "antibiotic", "other"],
  estudios: ["bloodTest", "xRay", "ultrasound", "ctScan", "mri", "echocardiogram", "other"],
  traslados: ["taxi", "uber", "ambulance", "bus", "parking", "other"],
  cuidado: ["nurse", "caregiver", "diapers", "wheelchair", "supplies", "other"],
  consulta: ["primaryCare", "cardiology", "neurology", "oncology", "physicalTherapy", "psychiatry", "other"],
  tramites: ["paperworkService", "legalization", "disabilityCertificate", "certifiedCopy", "governmentFee", "other"],
  otro: ["orthopedics", "eyeglasses", "other"],
}
const FREC = [["unico", "once"], ["mensual", "monthly"], ["trimestral", "quarterly"]] as const
const today = () => new Date().toLocaleDateString("en-CA")
const str = (v: unknown) => (typeof v === "string" ? v : "")
const num = (v: unknown) => (typeof v === "number" ? v : 0)
type Format = ReturnType<typeof useFormat>
const longDay = (f: Format, d: string) => f.dateTime(new Date(d + "T12:00:00"), { day: "numeric", month: "long" })

// Próximo vencimiento de un gasto que se repite (gastoSemaforo del prototipo), escrito en lugar de un color.
function vencimiento(t: Translator<"careExpenses">, f: Format, d: Record<string, unknown>): { text: string; tone: "danger" | "amber" | "neutral" } | null {
  const dias = d.frecuencia === "mensual" ? 30 : d.frecuencia === "trimestral" ? 90 : null
  if (!dias || !d.fecha) return null
  const prox = new Date(str(d.fecha) + "T12:00:00")
  prox.setDate(prox.getDate() + dias)
  const key = prox.toLocaleDateString("en-CA")
  const diff = Math.round((Date.parse(key + "T12:00:00") - Date.parse(today() + "T12:00:00")) / 86400000)
  if (diff < 0) return { text: t("due.overdue"), tone: "danger" }
  if (diff === 0) return { text: t("due.today"), tone: "danger" }
  if (diff <= 5) return { text: t("due.inDays", { count: diff }), tone: "amber" }
  return { text: t("due.next", { date: longDay(f, key) }), tone: "neutral" }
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

// C3: `inicial` trae lo entendido por voz para corregirlo antes de guardar. C4: un gasto nuevo va en la moneda de la
// cuenta (`moneda`); uno ya cargado conserva la suya.
function GastoForm({ state, item, inicial, moneda, onDone }: { state: CircleItemsState; item?: CircleItem; inicial?: Record<string, unknown>; moneda: string; onDone: () => void }) {
  const toast = useToast()
  const t = useTranslations("careExpenses")
  const tc = useTranslations("common")
  const d = item?.data ?? inicial ?? {}
  const monedaForm = item ? monedaDeGasto(item) : str(inicial?.moneda) || moneda
  const dec = separadorDecimal(monedaForm)
  const [c, setC] = useState<Cat | null>((d.categoria as Cat) ?? null)
  const [monto, setMonto] = useState(item || num(d.monto) ? String(num(d.monto)).replace(".", dec) : "")
  const [frec, setFrec] = useState<string>(str(d.frecuencia) || "unico")
  const [desc, setDesc] = useState(str(d.descripcion))
  const [tel, setTel] = useState(str(d.telefono))
  const [nota, setNota] = useState(str(d.nota))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [remove, setRemove] = useState(false)
  async function save() {
    const m = leerMonto(monto)
    if (!c) return setError(t("form.chooseCategory"))
    if (!monto || !Number.isFinite(m) || m < 0) return setError(t("form.enterAmount"))
    setBusy(true)
    try {
      // La fecha del movimiento es la de su carga; corregir no la cambia.
      await state.write(item ?? null, { categoria: c, monto: m, moneda: monedaForm, frecuencia: frec, descripcion: desc.trim(), telefono: tel.trim(), nota: nota.trim(), fecha: item ? str(d.fecha) || today() : str(inicial?.fecha) || today() })
      toast(item ? t("form.updated") : t("form.saved"))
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
      toast(t("form.removed"))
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
        <Choices legend={t("form.category")} name="g-cat" options={CATS.map((x) => [x.key, t(`categories.${x.key}`)] as const)} icons={Object.fromEntries(CATS.map((x) => [x.key, x.icon]))} value={c} allowNone={false} onChange={(v) => setC(v as Cat)} />
        <div>
          <label className="cuidado-label" htmlFor="g-monto">
            {t("form.amountIn", { currency: nombreMoneda(t, monedaForm) })}
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[1.125rem] text-care-muted" aria-hidden="true">
              {(MONEDAS[monedaForm]?.simbolo ?? monedaForm).trim()}
            </span>
            <input id="g-monto" className="cuidado-field num" inputMode="decimal" style={{ maxWidth: "12rem" }} aria-describedby="g-monto-ayuda" placeholder="0" value={monto} onChange={(e) => setMonto(e.target.value)} />
          </div>
          <p id="g-monto-ayuda" className="cuidado-hint mt-1.5">
            {t("form.amountHint", { currency: nombreMoneda(t, monedaForm), separator: dec === "," ? "comma" : "point" })}
          </p>
        </div>
        <Choices legend={t("form.repeats")} name="g-frec" options={FREC.map(([k, label]) => [k, t(`frequency.${label}`)] as const)} value={frec} allowNone={false} onChange={(v) => setFrec(v ?? "unico")} />
        {c && (
          <Choices
            legend={t("form.suggestions")}
            name="g-sug"
            options={SUGERENCIAS[c].map((k) => [k, t(`suggestions.${k}`)] as const)}
            value={SUGERENCIAS[c].find((k) => t(`suggestions.${k}`) === desc) ?? null}
            onChange={(v) => setDesc(!v || v === "other" ? "" : t(`suggestions.${v as Sugerencia}`))}
          />
        )}
        {field("g-d", t("form.description"), desc, setDesc, { max: 300, placeholder: t("form.descriptionPlaceholder") })}
        {field("g-tel", t("form.phone"), tel, setTel, { type: "tel", max: 60, placeholder: t("form.phonePlaceholder") })}
        {field("g-nota", t("form.note"), nota, setNota, { max: 500, placeholder: t("form.notePlaceholder") })}
        {error && (
          <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button className="cuidado-btn sm:flex-1" disabled={busy}>
            {busy ? t("form.saving") : item ? t("form.saveChanges") : t("form.save")}
          </button>
          <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={onDone}>
            {tc("ui.cancel")}
          </button>
        </div>
        {item &&
          (remove ? (
            <div role="group" aria-label={t("form.removeGroup")} className="space-y-3 rounded-2xl border border-care-line p-4">
              <p className="font-medium">{str(d.descripcion) ? t("form.removeNamed", { name: str(d.descripcion) }) : t("form.removeUnnamed")}</p>
              <p className="text-[0.9375rem] text-care-muted">{t("form.removeDetail")}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`cuidado-btn-outline ${btnSm} !text-care-danger-ink`} disabled={busy} onClick={() => void quitar()}>
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                  {t("actions.yesRemove")}
                </button>
                <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={busy} onClick={() => setRemove(false)}>
                  {t("actions.no")}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={`cuidado-btn-ghost ${btnSm} -ml-3 !text-care-danger-ink`} disabled={busy} onClick={() => setRemove(true)}>
              <Trash2 className="h-5 w-5" aria-hidden="true" />
              {t("form.removeThis")}
            </button>
          ))}
      </form>
    </Card>
  )
}

type Miembro = { id: string; name: string; self: boolean; enabled: boolean }
// Texto solo para lectores de pantalla dentro de un botón («Enviar resumen<sr> a Paula</sr>»).
const sr = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>
/* «¿Con quién compartís los gastos?» (CU-10): varias personas, cada una con su envío. Se guarda en el
   perfil privado; el atajo del círculo solo precarga el nombre (el teléfono lo escribe la persona). */
function Compartir({ profile, patient, texto }: { profile: PersonalProfileState; patient: CarePatientSummary | null; texto: () => string | null }) {
  const toast = useToast()
  const t = useTranslations("careExpenses")
  const tc = useTranslations("common")
  const contactos = profile.data ? contactosGastos(profile.data, t("share.unnamedContact")) : []
  const [form, setForm] = useState<ContactoGastos | null>(null)
  const [error, setError] = useState("")
  const [quitar, setQuitar] = useState<string | null>(null)
  const [miembros, setMiembros] = useState<Miembro[] | null>(null)
  // El directorio se pide una vez al abrir el formulario (no con cada tecla).
  const abierto = form !== null
  useEffect(() => {
    if (!patient || !abierto) return
    let live = true
    fetch(`/api/care/circles/${patient.circleId}/coordination`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setMiembros(((d?.members ?? []) as Miembro[]).filter((m) => !m.self && m.enabled)))
      .catch(() => live && setMiembros([]))
    return () => {
      live = false
    }
  }, [patient, abierto])
  const guardar = (lista: ContactoGastos[], aviso: string) =>
    profile
      .save({ compartirGastosCon: lista, compartirGastos: null })
      .then(() => {
        toast(aviso)
        setForm(null)
        setQuitar(null)
      })
      .catch((e) => setError((e as Error).message))
  function enviar(c: ContactoGastos) {
    const resumen = texto()
    if (!resumen) return toast(t("share.nothingInPeriod"), "info")
    window.open(whatsappGastos(c.telefono, resumen), "_blank", "noopener")
  }
  const frecuencia = (f: string) => (f === "mensual" ? t("share.every.monthly") : f === "semanal" ? t("share.every.weekly") : t("share.every.once"))
  return (
    <Card label="g-comp" /* i18n-ignore: id del título */ className="space-y-3">
      <CardTitle id="g-comp" icon={Users}>
        {t("share.title")}
      </CardTitle>
      {patient && (
        <p className="text-[0.9375rem] text-care-muted">
          {t("share.inApp", { name: patient.name.split(" ")[0] })}{" "}
          <Link href={`/cuidado/${patient.circleId}/integrantes`} className="font-medium text-care-purple-ink underline underline-offset-2">
            {t("share.addFamily")}
          </Link>
        </p>
      )}
      {contactos.length > 0 && (
        <ul className="divide-y divide-care-line" aria-label={t("share.listLabel")}>
          {contactos.map((c) => (
            <li key={c.id} className="space-y-2 py-3">
              <div>
                <p className="font-medium [overflow-wrap:anywhere]">{c.nombre}</p>
                <p className="text-[0.9375rem] text-care-muted">
                  {c.telefono ? `WhatsApp ${c.telefono}` : t("share.noPhone")} · {frecuencia(c.frecuencia)}
                </p>
              </div>
              {quitar === c.id ? (
                <div role="group" aria-label={t("share.removeGroup", { name: c.nombre })} className="flex flex-wrap items-center gap-2">
                  <span className="text-[0.9375rem]">{t("share.removeQuestion", { name: c.nombre })}</span>
                  <button type="button" className={`cuidado-btn-outline ${btnSm} !text-care-danger-ink`} onClick={() => void guardar(contactos.filter((x) => x.id !== c.id), t("share.removed"))}>
                    {t("actions.yesRemove")}
                  </button>
                  <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={() => setQuitar(null)}>
                    {t("actions.no")}
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={`cuidado-btn ${btnSm}`} onClick={() => enviar(c)}>
                    <Send className="h-5 w-5" aria-hidden="true" />
                    {t.rich("share.send", { name: c.nombre, sr })}
                  </button>
                  <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => { setError(""); setForm(c) }}>
                    <Pencil className="h-5 w-5" aria-hidden="true" />
                    {t.rich("share.edit", { name: c.nombre, sr })}
                  </button>
                  <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={() => setQuitar(c.id)}>
                    <Trash2 className="h-5 w-5" aria-hidden="true" />
                    {t.rich("share.remove", { name: c.nombre, sr })}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {form ? (
        <form
          id="compartir-gastos-form"
          className="space-y-4 rounded-2xl border border-care-line p-4"
          aria-label={contactos.some((c) => c.id === form.id) ? t("share.editForm", { name: form.nombre }) : t("share.add")}
          onSubmit={(e) => {
            e.preventDefault()
            const nombre = form.nombre.trim()
            if (!nombre) return setError(t("share.enterName"))
            const next = { ...form, nombre, telefono: form.telefono.trim() }
            void guardar(contactos.some((c) => c.id === form.id) ? contactos.map((c) => (c.id === form.id ? next : c)) : [...contactos, next], t("share.saved"))
          }}
        >
          {miembros && miembros.length > 0 && !contactos.some((c) => c.id === form.id) && (
            <Choices legend={t("share.pickMember")} name="cg-miembro" hint={t("share.pickMemberHint")} options={miembros.map((m) => [m.id, m.name] as const)} value={miembros.find((m) => m.name === form.nombre)?.id ?? null} onChange={(v) => setForm((x) => x && { ...x, nombre: miembros.find((m) => m.id === v)?.name ?? x.nombre })} />
          )}
          <div>
            <label className="cuidado-label" htmlFor="cg-nombre">
              {t("share.name")}
            </label>
            <input id="cg-nombre" className="cuidado-field" maxLength={120} placeholder={t("share.namePlaceholder")} value={form.nombre} onChange={(e) => setForm((x) => x && { ...x, nombre: e.target.value })} />
          </div>
          <div>
            <label className="cuidado-label" htmlFor="cg-tel">
              {t("share.whatsapp")}
            </label>
            <input id="cg-tel" className="cuidado-field" type="tel" maxLength={60} placeholder={t("share.phonePlaceholder")} value={form.telefono} onChange={(e) => setForm((x) => x && { ...x, telefono: e.target.value })} />
          </div>
          <Choices legend={t("share.frequency")} name="cg-frec" options={[["mensual", t("share.frequencyOptions.monthly")], ["semanal", t("share.frequencyOptions.weekly")], ["unico", t("share.frequencyOptions.once")]]} value={form.frecuencia} allowNone={false} onChange={(v) => setForm((x) => x && { ...x, frecuencia: (v ?? "mensual") as ContactoGastos["frecuencia"] })} />
          {error && (
            <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="cuidado-btn sm:flex-1">{t("actions.save")}</button>
            <button type="button" className="cuidado-btn-outline" onClick={() => setForm(null)}>
              {tc("ui.cancel")}
            </button>
          </div>
          <Note>{t("share.note")}</Note>
        </form>
      ) : (
        <>
          {contactos.length === 0 && <p className="text-care-muted">{t("share.empty")}</p>}
          <button type="button" id="btn-compartir-gastos" className={`cuidado-btn-outline ${btnSm}`} disabled={!profile.data || contactos.length >= 20} onClick={() => { setError(""); setForm({ id: crypto.randomUUID(), nombre: "", telefono: "", frecuencia: "mensual" }) }}>
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            {contactos.length ? t("share.addAnother") : t("share.add")}
          </button>
        </>
      )}
    </Card>
  )
}

const PERIODOS = [["mes", "month"], ["tres", "three"], ["todo", "all"]] as const

/* Gastos de una persona o, sin persona, los tuyos (renderGastos del prototipo). */
export function GastosScreen({ patient }: { patient: CarePatientSummary | null }) {
  const toast = useToast()
  const t = useTranslations("careExpenses")
  const locale = useLocale()
  const f = useFormat()
  const i18n = { t, locale }
  const profile = usePersonalProfile(true)
  const circle = useCircleItems(patient, "gasto", true)
  const own = useOwnGastos(profile)
  const state = patient ? circle : own
  const [form, setForm] = useState<CircleItem | "nuevo" | null>(null)
  // C3 (ADR-039): «Cargar por voz» solo en los gastos de una persona (la asistencia exige un círculo).
  const [voz, setVoz] = useState(false)
  const [inicial, setInicial] = useState<Record<string, unknown> | undefined>(undefined)
  const [periodo, setPeriodo] = useState<string>("tres")
  const yo = !patient || patient.role === "patient"
  const items = state.items ?? []
  const total = items.reduce((a, i) => a + num(i.data.monto), 0)
  // C4 (ADR-040): sin conversión; los totales se suman por moneda. Revisión final: sin el perfil (cargando o con error)
  // no se sabe la moneda de la cuenta y no se carga un gasto nuevo, porque la moneda de un gasto no se cambia después.
  const moneda = profile.data ? monedaDe(profile.data) : null
  const enMonedas = (lista: typeof items) => textoTotales(totalesPorMoneda(lista), moneda ?? "ARS")
  const quien = yo ? t("you") : (patient?.name ?? "")
  const shown = [...enPeriodo(items, periodo as Periodo, today())].sort((a, b) => str(b.data.fecha).localeCompare(str(a.data.fecha)))
  const porCat = CATS.map((c) => [c, shown.filter((i) => i.data.categoria === c.key)] as const)
  // CU-10: lo que se comparte es lo del período elegido, y el texto lo dice.
  // CU-10: el texto que se comparte sale en el idioma de quien lo envía.
  const resumen = () => resumenGastos(i18n, items, { quien, periodo: periodo as Periodo, hoy: today() })
  const guard = (fn: () => void) => () => (shown.length ? fn() : toast(items.length ? t("screen.nothingInPeriod") : t("screen.nothingYet"), "info"))
  const wa = guard(() => window.open(whatsappGastos("", resumen()), "_blank", "noopener"))
  const mail = guard(() => window.location.assign(`mailto:?subject=${encodeURIComponent(t("report.mailSubject"))}&body=${encodeURIComponent(resumen().replace(/\*/g, ""))}`))
  const copy = guard(() =>
    navigator.clipboard
      ?.writeText(resumen().replace(/\*/g, ""))
      .then(() => toast(t("report.copied")))
      .catch(() => toast(t("report.copyFailed"), "error")),
  )
  const os = guard(() =>
    window.location.assign(`mailto:?subject=${encodeURIComponent(t("report.healthPlanSubject"))}&body=${encodeURIComponent(t("report.healthPlanBody", { summary: resumen().replace(/\*/g, "") }))}`),
  )
  const total$ = (chunks: ReactNode) => (
    <span id="gastos-total-disp" className="num font-medium text-care-ink">
      {chunks}
    </span>
  )
  const sub = total > 0 ? t.rich("screen.totalLine", { amount: enMonedas(items), who: quien, count: items.length, total: total$ }) : t.rich("screen.emptyLine", { amount: enMonedas(items), who: patient ? patient.name : t("you"), total: total$ })
  if (form)
    return (
      <ScreenBody>
        <PageHead title={form === "nuevo" ? t("screen.newTitle") : t("screen.editTitle")} sub={patient ? t("screen.subFor", { name: patient.name }) : t("screen.subOwn")} />
        <GastoForm state={state} item={form === "nuevo" ? undefined : form} inicial={form === "nuevo" ? inicial : undefined} moneda={moneda ?? "ARS"} onDone={() => { setForm(null); setInicial(undefined) }} />
      </ScreenBody>
    )
  // «medicación, estudios ni otro»: el «ni» del español no lo da Intl.ListFormat; en inglés, «medication, tests, or other».
  const sinGastos = (labels: string[]) => (locale === "es-AR" ? labels.join(", ").replace(/, ([^,]*)$/, " ni $1") : f.list(labels, "disjunction"))
  const informar = (
    <Card label="g-inf" /* i18n-ignore: id del título */ className="space-y-3">
      <CardTitle id="g-inf" icon={Send}>
        {t("report.title")}
      </CardTitle>
      <p className="text-[0.9375rem] text-care-muted">{t("report.intro")}</p>
      <p className="text-[0.9375rem] text-care-muted">
        {t.rich("report.includes", { period: periodoTexto(i18n, periodo as Periodo, today(), true), b: (c) => <span className="font-medium text-care-ink">{c}</span> })}
      </p>
      <ul className="space-y-2">
        {(
          [
            ["whatsapp", MessageCircle, wa],
            ["mail", Mail, mail],
            ["copy", Copy, copy],
            ["healthPlan", Building2, os],
          ] as const
        ).map(([key, Icon, fn]) => (
          <li key={key}>
            <button type="button" className="cuidado-btn-outline w-full justify-start text-left" onClick={fn}>
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t(`report.${key}`)}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
  return (
    <ScreenBody wide>
      <PageHead
        title={t("screen.title")}
        sub={sub}
        actions={
          <>
            <button type="button" className="cuidado-btn" disabled={!moneda} onClick={() => setForm("nuevo")}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t("screen.add")}
            </button>
            {patient && !voz && (
              <button type="button" className="cuidado-btn-outline" disabled={!moneda} onClick={() => setVoz(true)}>
                <Mic className="h-5 w-5" aria-hidden="true" />
                {t("screen.addByVoice")}
              </button>
            )}
          </>
        }
      />
      {patient && profile.error && !moneda && (
        <ErrorBox onRetry={() => void profile.reload()}>{t("screen.currencyError")}</ErrorBox>
      )}
      {patient && voz && moneda && (
        <CargarPorVoz
          kind="gasto"
          persona={firstName(patient.name)}
          moneda={moneda}
          onGuardar={async (data) => {
            await circle.write(null, data)
            toast(t("form.saved"))
            setVoz(false)
          }}
          onCorregir={(data) => {
            setInicial(data)
            setVoz(false)
            setForm("nuevo")
          }}
          onCerrar={() => setVoz(false)}
        />
      )}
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
                <h2 className="text-[1.125rem] font-medium">{patient ? t("screen.emptyTitleFor", { name: patient.name.split(" ")[0] }) : t("screen.emptyTitle")}</h2>
                <p className="text-care-muted">{t("screen.emptyText")}</p>
                <button type="button" className="cuidado-btn mx-auto" onClick={() => setForm("nuevo")}>
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  {t("screen.addFirst")}
                </button>
              </div>
            </Card>
          )}
          {items.length > 0 && (
            <>
              <Choices legend={t("screen.show")} name="g-periodo" options={PERIODOS.map(([k, label]) => [k, t(`periods.${label}`)] as const)} value={periodo} allowNone={false} onChange={(v) => setPeriodo(v ?? "tres")} />
              <Card label="g-movs" /* i18n-ignore: id del título */>
                <CardTitle id="g-movs" icon={Receipt} extra={<span className="cuidado-tag bg-care-bg2 text-care-ink">{enMonedas(shown)}</span>}>
                  {t("screen.entries")}
                </CardTitle>
                {shown.length === 0 ? (
                  <Empty>{t("screen.noneInPeriod")}</Empty>
                ) : (
                  <ul className="mt-1 divide-y divide-care-line" id="gastos-card-movs">
                    {shown.map((i) => {
                      const c = cat(i.data.categoria)
                      const v = vencimiento(t, f, i.data)
                      const frecuencia = i.data.frecuencia === "mensual" ? t("repeats.monthly") : i.data.frecuencia === "trimestral" ? t("repeats.quarterly") : t("repeats.once")
                      return (
                        <li key={i.id} className="flex items-start gap-3 py-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-care-bg2" aria-hidden="true">
                            <c.icon className="h-5 w-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="care-literal block font-medium">{str(i.data.descripcion) || t("expense")}</span>
                            <span className="block text-[0.9375rem] text-care-muted">
                              {t(`categories.${c.key}`)} · {longDay(f, str(i.data.fecha))} · {frecuencia}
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
                            <span className="num font-medium">{formatoMonto(num(i.data.monto), monedaDeGasto(i))}</span>
                            <button type="button" className="cuidado-btn-ghost text-[0.9375rem]" aria-label={str(i.data.descripcion) ? t("screen.editNamed", { name: str(i.data.descripcion) }) : t("screen.editUnnamed")} onClick={() => setForm(i)}>
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                              {t("actions.edit")}
                            </button>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Card>
              <Card label="g-cats" /* i18n-ignore: id del título */>
                <CardTitle id="g-cats" icon={BarChart3}>
                  {t("screen.byCategory")}
                </CardTitle>
                <ul className="mt-2 divide-y divide-care-line">
                  {porCat
                    .filter(([, v]) => v.some((i) => num(i.data.monto) > 0))
                    .map(([c, v]) => (
                      <li key={c.key} className="flex items-center gap-3 py-2">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-care-bg2" aria-hidden="true">
                          <c.icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">{t(`categories.${c.key}`)}</span>
                        <span className="num font-medium" id={`gtile-${c.key}`}>
                          {enMonedas(v)}
                        </span>
                      </li>
                    ))}
                </ul>
                {porCat.some(([, v]) => !v.some((i) => num(i.data.monto) > 0)) && (
                  <p className="mt-2 text-[0.9375rem] text-care-muted">
                    {t("screen.noneIn", { list: sinGastos(porCat.filter(([, v]) => !v.some((i) => num(i.data.monto) > 0)).map(([c]) => t(`categories.${c.key}`).toLocaleLowerCase(locale))) })}
                  </p>
                )}
              </Card>
            </>
          )}
        </div>
        <div className="min-w-0 space-y-5">
          <Compartir profile={profile} patient={patient} texto={() => (shown.length ? resumen() : null)} />
          {informar}
        </div>
      </div>
    </ScreenBody>
  )
}
