"use client"
import { useCallback, useMemo, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import type { CircleItem } from "@/lib/care/quick-items"
import { css, famColor, famTheme } from "./css"
import type { CarePerson } from "./people"
import { Bnav, FloatingPills, Screen, Topbar, useToast, useViendoToast } from "./shell"
import { useCircleItems, type CircleItemsState } from "./items"
import { usePersonalProfile, type PersonalProfileState } from "./profile"

type People = { yo: CarePerson | null; familiares: CarePerson[] }
type Cat = "medicacion" | "estudios" | "traslados" | "cuidado" | "consulta" | "tramites" | "otro"
// GASTOS_CAT_INFO (6603) y las opciones del formulario (2087).
const CATS: { key: Cat; label: string; ico: string; bg: string }[] = [
  { key: "medicacion", label: "medicación", ico: "💊", bg: "var(--rose-l)" },
  { key: "estudios", label: "estudios", ico: "🔬", bg: "var(--purple-l)" },
  { key: "traslados", label: "traslados", ico: "🚗", bg: "rgba(184,131,42,.12)" },
  { key: "cuidado", label: "cuidado", ico: "🛏️", bg: "rgba(60,160,100,.12)" },
  { key: "consulta", label: "consulta", ico: "🏥", bg: "rgba(20,15,35,.06)" },
  { key: "tramites", label: "trámites", ico: "📋", bg: "rgba(83,74,183,.12)" },
  { key: "otro", label: "otro", ico: "➕", bg: "rgba(20,15,35,.06)" },
]
const TILES: Cat[] = ["medicacion", "estudios", "traslados", "cuidado", "tramites"]
// GASTOS_SUGERENCIAS (6736).
const SUGERENCIAS: Record<Cat, string[]> = {
  medicacion: ["Farmacia", "Medicamento crónico", "Insulina", "Anticoagulante", "Oncológico", "Antibiótico", "Otro"],
  estudios: ["Análisis de sangre", "Radiografía", "Ecografía", "Tomografía", "Resonancia", "Ecocardiograma", "Otro"],
  traslados: ["Remis / taxi", "UBER", "Ambulancia", "Colectivo", "Estacionamiento", "Otro"],
  cuidado: ["Enfermera/o", "Cuidador/a profesional", "Pañales", "Silla de ruedas", "Insumos", "Otro"],
  consulta: ["Consulta clínica", "Cardiología", "Neurología", "Oncología", "Kinesiología", "Psiquiatría", "Otro"],
  tramites: ["Gestoría", "Sellado / legalización", "Certificado de discapacidad (CUD)", "Fotocopia certificada", "Timbrado / tasa", "Otro"],
  otro: ["Ortopedia", "Óptica", "Otro"],
}
const fmt = (n: number) => "$" + Math.round(n).toLocaleString("es-AR")
const today = () => new Date().toLocaleDateString("en-CA")
const str = (v: unknown) => (typeof v === "string" ? v : "")
const num = (v: unknown) => (typeof v === "number" ? v : 0)

// gastoSemaforo (6650): próximo vencimiento de un gasto que se repite.
function semaforo(d: Record<string, unknown>) {
  const dias = d.frecuencia === "mensual" ? 30 : d.frecuencia === "trimestral" ? 90 : null
  if (!dias || !d.fecha) return null
  const prox = new Date(str(d.fecha) + "T12:00:00")
  prox.setDate(prox.getDate() + dias)
  const diff = Math.round((Date.parse(prox.toLocaleDateString("en-CA") + "T12:00:00") - Date.parse(today() + "T12:00:00")) / 86400000)
  if (diff <= 0) return { dot: "🔴", bg: "rgba(212,83,126,.15)", color: "var(--rose-t)", texto: diff === 0 ? "vence hoy" : "vencido" }
  if (diff <= 5) return { dot: "🟡", bg: "rgba(184,131,42,.15)", color: "#9A6B12", texto: `en ${diff} día${diff > 1 ? "s" : ""}` }
  return { dot: "🟢", bg: "rgba(60,160,100,.13)", color: "var(--green-t)", texto: prox.toLocaleDateString("es-AR", { day: "numeric", month: "short" }) }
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

function GastoForm({ state, onDone }: { state: CircleItemsState; onDone: () => void }) {
  const toast = useToast()
  const [cat, setCat] = useState<Cat | "">("")
  const [monto, setMonto] = useState("")
  const [frec, setFrec] = useState<"unico" | "mensual" | "trimestral">("unico")
  const [desc, setDesc] = useState("")
  const [tel, setTel] = useState("")
  const [nota, setNota] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function save() {
    const m = Number(monto.replace(",", "."))
    if (!cat) return setError("Elegí la categoría.")
    if (!monto || !Number.isFinite(m) || m < 0) return setError("Escribí el monto.")
    setBusy(true)
    try {
      await state.write(null, { categoria: cat, monto: m, frecuencia: frec, descripcion: desc.trim(), telefono: tel.trim(), nota: nota.trim(), fecha: today() })
      toast("Gasto guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div id="g-form" style={css("margin-bottom:12px")}>
      <div className="card">
        <div className="g2" style={css("margin-bottom:10px")}>
          <div>
            <label htmlFor="g-c">Categoría</label>
            <select className="inp" id="g-c" value={cat} onChange={(e) => setCat(e.target.value as Cat)} style={css("color:var(--muted)")}>
              <option value="">Seleccionar...</option>
              {CATS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.ico} {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="g-m">Monto $</label>
            <input className="inp" id="g-m" type="number" inputMode="decimal" min="0" placeholder="0" value={monto} onChange={(e) => setMonto(e.target.value)} />
          </div>
        </div>
        <div className="field" style={css("margin-bottom:10px")}>
          <label id="g-frec">¿Se repite?</label>
          <div className="opts" style={css("margin-bottom:0")} role="radiogroup" aria-labelledby="g-frec">
            {(["unico", "mensual", "trimestral"] as const).map((f) => (
              <button type="button" key={f} role="radio" aria-checked={frec === f} className={`opt${frec === f ? " sel" : ""}`} onClick={() => setFrec(f)}>
                {f === "unico" ? "único" : f}
              </button>
            ))}
          </div>
        </div>
        {cat && (
          <div id="g-sugerencias" style={css("display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px")}>
            {SUGERENCIAS[cat].map((sg) => (
              <button type="button" key={sg} onClick={() => setDesc(sg === "Otro" ? "" : sg)} style={css("padding:5px 10px;border-radius:6px;font-size:0.8125rem;font-family:inherit;cursor:pointer;background:rgba(20,15,35,.06);border:1px solid rgba(20,15,35,.1);color:var(--muted)")}>
                {sg}
              </button>
            ))}
          </div>
        )}
        <div className="field" style={css("margin-bottom:8px")}>
          <label htmlFor="g-d">Descripción</label>
          <input className="inp" id="g-d" placeholder="ej: Farmacia del barrio, análisis..." maxLength={300} value={desc} onChange={(e) => setDesc(e.target.value)} />
        </div>
        <div className="field" style={css("margin-bottom:8px")}>
          <label htmlFor="g-tel">Teléfono del lugar (opcional)</label>
          <input className="inp" id="g-tel" type="tel" placeholder="ej: 11 4567-8900" maxLength={60} value={tel} onChange={(e) => setTel(e.target.value)} />
        </div>
        <div className="field" style={css("margin-bottom:10px")}>
          <label htmlFor="g-nota">Nota (para compartir con familia)</label>
          <input className="inp" id="g-nota" placeholder="ej: lo pidió el cardiólogo, es el genérico..." maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} />
        </div>
        {error && (
          <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
            <div className="as">{error}</div>
          </div>
        )}
        <div className="g2">
          <button type="button" className="btn b-grad" disabled={busy} onClick={() => void save()}>
            {busy ? "Guardando…" : "Guardar"}
          </button>
          <button type="button" className="btn b-out" disabled={busy} onClick={onDone}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  )
}

/* sc-gastos (cuidador.html 2059–2198, renderGastos 6688). */
export function Gastos({ people, person, patient, work, logoutForm }: { people: People; person: CarePerson | null; patient: CarePatientSummary | null; work: string | null; logoutForm: string }) {
  useViendoToast()
  const toast = useToast()
  const profile = usePersonalProfile(true)
  const circle = useCircleItems(patient, "gasto", true)
  const own = useOwnGastos(profile)
  const state = patient ? circle : own
  const [form, setForm] = useState(false)
  const [cfg, setCfg] = useState(false)
  const [cg, setCg] = useState({ nombre: "", telefono: "", frecuencia: "mensual" as "mensual" | "semanal" | "unico" })
  const [remove, setRemove] = useState<string | null>(null)
  const yo = !patient || patient.role === "patient"
  const current = yo ? "yo" : patient.circleId
  const accent = yo ? "var(--text)" : famColor(person?.colorIndex ?? 0).bottom
  const items = state.items ?? []
  const total = items.reduce((a, i) => a + num(i.data.monto), 0)
  const porCat = (k: Cat) => items.filter((i) => i.data.categoria === k).reduce((a, i) => a + num(i.data.monto), 0)
  const quien = yo ? "vos" : (patient?.name ?? "")
  const compartir = profile.data?.compartirGastos ?? null
  const resumen = () =>
    [
      `*Resumen de gastos · ${quien}*`,
      new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }),
      "",
      ...items.map((i) => `• ${str(i.data.descripcion) || "Gasto"} — ${CATS.find((c) => c.key === i.data.categoria)?.label ?? "otro"} — ${fmt(num(i.data.monto))}${i.data.nota ? ` (${str(i.data.nota)})` : ""}`),
      "",
      `*Total: ${fmt(total)}*`,
      "Preparado con Bata Gris",
    ].join("\n")
  const guard = (fn: () => void) => () => (items.length ? fn() : toast("Todavía no cargaste gastos para informar"))
  const wa = guard(() => window.open(`https://wa.me/${(compartir?.telefono ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(resumen())}`, "_blank", "noopener"))
  const mail = guard(() => window.location.assign(`mailto:?subject=${encodeURIComponent("Resumen de gastos médicos · Bata Gris")}&body=${encodeURIComponent(resumen().replace(/\*/g, ""))}`))
  const copy = guard(() =>
    navigator.clipboard
      ?.writeText(resumen().replace(/\*/g, ""))
      .then(() => toast("Resumen copiado. Podés pegarlo en cualquier chat, mail o documento."))
      .catch(() => toast("No pudimos copiar el resumen")),
  )
  const os = guard(() =>
    window.location.assign(
      `mailto:?subject=${encodeURIComponent("Resumen de gastos médicos para reintegro · Bata Gris")}&body=${encodeURIComponent(`Estimados,\n\nAdjunto el detalle de gastos médicos del período para gestión de reintegro.\n\n${resumen().replace(/\*/g, "")}\n\nQuedo a disposición ante cualquier consulta.\nSaludos.`)}`,
    ),
  )
  return (
    <Screen id="gastos" style={famTheme(yo ? null : (person?.colorIndex ?? 0))}>
      <FloatingPills work={work} logoutForm={logoutForm} />
      <Topbar
        logo="bata gris · gastos"
        title={fmt(total)}
        titleId="gastos-total-disp"
        titleStyle={{ color: accent }}
        sub={
          <>
            {total > 0 ? `total · ${quien} · ${items.length} movimiento${items.length > 1 ? "s" : ""}` : "sin gastos cargados todavía"}
          </>
        }
        subId="gastos-sub"
      />
      <main className="scroll" id="care-content">
        <div className="ggrid" style={css("margin-bottom:13px")}>
          {TILES.map((k) => {
            const c = CATS.find((x) => x.key === k)!
            return (
              <div className="gtile" key={k}>
                <div className="gcat">
                  {c.ico} {c.label}
                </div>
                <div className="gamt" id={`gtile-${k}`}>
                  {fmt(porCat(k))}
                </div>
              </div>
            )
          })}
        </div>
        <div className="slabel">últimos movimientos</div>
        <div id="gastos-card-movs" style={css("margin-bottom:12px")}>
          {state.error && <div style={css("font-size:0.875rem;color:var(--rose-t)")}>{state.error}</div>}
          {state.items && items.length === 0 && (
            <div style={css("font-size:0.9375rem;color:var(--muted);padding:12px 0")} id="gastos-empty-msg">
              Todavía no cargaste gastos. Usá + agregar para sumar uno.
            </div>
          )}
          {[...items].reverse().map((i) => {
            const c = CATS.find((x) => x.key === i.data.categoria) ?? CATS[CATS.length - 1]
            const sem = semaforo(i.data)
            return (
              <div key={i.id}>
                <div className="li">
                  <div className="li-ico" style={{ background: c.bg }} aria-hidden="true">
                    {c.ico}
                  </div>
                  <div className="li-body">
                    <div className="li-title">
                      {str(i.data.descripcion) || "Gasto"}
                      {sem && <span style={{ ...css("display:inline-block;padding:1px 8px;border-radius:20px;font-size:0.6875rem;font-weight:500;margin-left:6px;white-space:nowrap"), background: sem.bg, color: sem.color }}>{sem.dot} próximo {sem.texto}</span>}
                    </div>
                    <div className="li-sub">
                      {c.label} · {new Date(str(i.data.fecha) + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" })}
                      {i.data.nota ? ` · ${str(i.data.nota)}` : ""}
                    </div>
                  </div>
                  <div style={css("font-size:1rem;font-weight:300;flex-shrink:0")}>{fmt(num(i.data.monto))}</div>
                  <button type="button" aria-label={`Quitar ${str(i.data.descripcion) || "gasto"}`} onClick={() => setRemove(i.id)} style={css("background:none;border:none;color:var(--muted2);font-size:0.9375rem;cursor:pointer;margin-left:6px")}>
                    ✕
                  </button>
                </div>
                {remove === i.id && (
                  <div style={css("display:flex;gap:8px;align-items:center;margin:6px 0;font-size:0.8125rem;color:var(--muted)")}>
                    ¿Quitar este gasto?
                    <button type="button" className="pill-r" style={css("border:none;cursor:pointer")} onClick={() => state.write(i, null, true).then(() => toast("Gasto quitado")).catch((e) => toast((e as Error).message))}>
                      sí, quitar
                    </button>
                    <button type="button" className="pill-m" style={css("border:none;cursor:pointer")} onClick={() => setRemove(null)}>
                      no
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {form && <GastoForm state={state} onDone={() => setForm(false)} />}
        <div className="card c-dark" style={css("margin-bottom:12px")}>
          <div style={css("display:flex;justify-content:space-between;align-items:center")}>
            <div>
              <div style={css("font-size:1rem;font-weight:500;color:var(--text);margin-bottom:2px")}>¿Compartir gastos con alguien?</div>
              <div style={css("font-size:0.8125rem;color:var(--muted)")} id="cg-frec-label">
                {compartir ? `${compartir.nombre || "Contacto"} · ${compartir.frecuencia}` : "Elegí con qué frecuencia querés enviar el resumen"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCg(compartir ?? { nombre: "", telefono: "", frecuencia: "mensual" })
                setCfg((v) => !v)
              }}
              id="btn-compartir-gastos"
              style={css("background:rgba(20,15,35,.07);border:1px solid rgba(20,15,35,.12);color:var(--muted);border-radius:var(--rs);padding:5px 12px;font-family:inherit;font-size:0.8125rem;cursor:pointer")}
            >
              {compartir ? "editar" : "configurar"}
            </button>
          </div>
          {cfg && (
            <div id="compartir-gastos-form" style={css("margin-top:12px;padding-top:12px;border-top:1px solid rgba(20,15,35,.06)")}>
              <input className="inp" aria-label="Nombre" placeholder="Nombre · ej: Hermana Paula" maxLength={120} value={cg.nombre} onChange={(e) => setCg((x) => ({ ...x, nombre: e.target.value }))} style={css("margin-bottom:8px")} />
              <input className="inp" aria-label="WhatsApp" type="tel" placeholder="WhatsApp · ej: 11 4567-8900" maxLength={60} value={cg.telefono} onChange={(e) => setCg((x) => ({ ...x, telefono: e.target.value }))} style={css("margin-bottom:10px")} />
              <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:8px")}>¿Con qué frecuencia querés compartirlo?</div>
              <div style={css("display:flex;gap:6px;margin-bottom:12px")} role="radiogroup" aria-label="Frecuencia">
                {(
                  [
                    ["mensual", "📅 Mensual"],
                    ["semanal", "📆 Semanal"],
                    ["unico", "📤 Único"],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    type="button"
                    key={k}
                    role="radio"
                    aria-checked={cg.frecuencia === k}
                    onClick={() => setCg((x) => ({ ...x, frecuencia: k }))}
                    style={css(`flex:1;padding:8px;border-radius:8px;font-size:0.9375rem;font-family:inherit;cursor:pointer;background:${cg.frecuencia === k ? "rgba(196,83,126,.12)" : "rgba(20,15,35,.06)"};border:1px solid ${cg.frecuencia === k ? "rgba(196,83,126,.6)" : "rgba(20,15,35,.1)"};color:${cg.frecuencia === k ? "var(--rose-t)" : "var(--muted)"}`)}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div style={css("display:flex;gap:8px")}>
                <button
                  type="button"
                  className="btn b-grad"
                  style={css("font-size:0.9375rem")}
                  onClick={() =>
                    profile
                      .save({ compartirGastos: cg })
                      .then(() => {
                        setCfg(false)
                        toast("Guardado. Te queda listo para enviar el resumen.")
                      })
                      .catch((e) => toast((e as Error).message))
                  }
                >
                  Guardar
                </button>
                <button type="button" className="btn b-out" style={css("font-size:0.9375rem")} onClick={() => setCfg(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
          {compartir && !cfg && (
            <div style={css("margin-top:10px;display:flex;gap:8px;flex-wrap:wrap")}>
              <button type="button" className="btn b-grad" onClick={wa} style={css("font-size:0.9375rem")}>
                📤 Enviar resumen ahora
              </button>
              <button type="button" className="btn b-out" onClick={() => profile.save({ compartirGastos: null }).then(() => toast("Contacto quitado"))} style={css("font-size:0.9375rem")}>
                Quitar todos
              </button>
            </div>
          )}
        </div>
        {!form && (
          <button type="button" className="btn b-grad" onClick={() => setForm(true)} style={css("margin-bottom:8px")}>
            + agregar gasto
          </button>
        )}
        <div style={css("background:rgba(83,74,183,.07);border:1px solid rgba(83,74,183,.25);border-radius:12px;padding:14px;margin-bottom:12px")}>
          <div style={css("font-size:1rem;font-weight:500;color:#6B5BC4;margin-bottom:4px")}>📤 Informar / comunicar gastos</div>
          <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:12px")}>Mandá el resumen a quien necesites — familiar, obra social o para tu propio registro</div>
          <div style={css("display:flex;flex-direction:column;gap:8px")}>
            {(
              [
                ["💬 Enviar resumen por WhatsApp", wa],
                ["✉️ Enviar resumen por mail", mail],
                ["📋 Copiar resumen para pegar en cualquier lado", copy],
                ["🏥 Informar a obra social / prepaga", os],
              ] as const
            ).map(([t, fn]) => (
              <button type="button" key={t} className="btn b-out" onClick={fn} style={css("font-size:0.9375rem;text-align:left;padding:10px 14px")}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </main>
      <Bnav active={null} yo={people.yo} familiares={people.familiares} current={current} hrefFor={(c) => (c === "yo" ? "/cuidado/gastos" : `/cuidado/${c}/gastos`)} />
    </Screen>
  )
}
