"use client"
import { useCallback, useEffect, useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { circleItemsSchema, type CircleItem, type ItemKind } from "@/lib/care/quick-items"
import { css } from "./css"
import { Acc, useToast } from "./shell"

/* Turnos, médicos del familiar y trámites del prototipo (1578–1896, renderTurnosMedicos 5175,
   renderMedicos 4266, renderTramites 8499) sobre los ítems compartidos del círculo. */
export function useCircleItems(patient: CarePatientSummary | null, kind: ItemKind, enabled: boolean) {
  const [items, setItems] = useState<CircleItem[] | null>(patient ? null : [])
  const [error, setError] = useState("")
  const base = patient ? `/api/care/circles/${patient.circleId}/items` : null
  const reload = useCallback(async () => {
    if (!base) return
    try {
      const r = await fetch(`${base}?kind=${kind}`, { cache: "no-store" })
      if (!r.ok) throw Error()
      setItems(circleItemsSchema.parse(await r.json()).items)
      setError("")
    } catch {
      setError("No pudimos consultar. Reintentá.")
    }
  }, [base, kind])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(reload)
  }, [enabled, reload])
  const write = useCallback(
    async (item: CircleItem | null, data: Record<string, unknown> | null, remove = false) => {
      if (!base) throw Error("Elegí a la persona que cuidás.")
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item?.id ?? crypto.randomUUID(), kind, expectedVersion: item?.version ?? 0, delete: remove, data: remove ? null : data }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw Error(d.error || "No pudimos guardar. Reintentá.")
      await reload()
    },
    [base, kind, reload],
  )
  return { items, error, reload, write }
}
export type CircleItemsState = ReturnType<typeof useCircleItems>

export const ESPECIALIDADES = [
  "Clínico/a general", "Cardiólogo/a", "Neurólogo/a", "Traumatólogo/a", "Oncólogo/a", "Geriatra", "Psiquiatra", "Psicólogo/a",
  "Endocrinólogo/a", "Gastroenterólogo/a", "Neumólogo/a", "Urólogo/a", "Ginecólogo/a", "Dermatólogo/a", "Oftalmólogo/a",
  "Otorrinolaringólogo/a", "Nefrólogo/a", "Hepatólogo/a", "Cirujano/a de trasplante", "Infectólogo/a", "Trabajador/a social",
  "Coordinador/a de trasplante", "Kinesiología", "Nutrición",
]
const todayKey = () => new Date().toLocaleDateString("en-CA")
const dmy = (v: string | null | undefined) => (v ? v.split("-").reverse().join("/") : "sin fecha")
const str = (v: unknown) => (typeof v === "string" ? v : "")

/* Selector «Especialidad · seleccionar...» con opción de escribir otra. */
function EspecialidadSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const [other, setOther] = useState(Boolean(value && !ESPECIALIDADES.includes(value)))
  return (
    <>
      <select className="inp" id={`${id}-sel`} aria-label="Especialidad" value={other ? "__otra__" : value} onChange={(e) => (e.target.value === "__otra__" ? (setOther(true), onChange("")) : (setOther(false), onChange(e.target.value)))} style={css("margin-bottom:8px;color:var(--muted)")}>
        <option value="">Especialidad · seleccionar...</option>
        {ESPECIALIDADES.map((e) => (
          <option key={e}>{e}</option>
        ))}
        <option value="__otra__">➕ Otra (escribir)</option>
      </select>
      {other && <input className="inp" id={id} aria-label="Especialidad" placeholder="Especialidad" maxLength={120} value={value} onChange={(e) => onChange(e.target.value)} style={css("margin-bottom:8px")} />}
    </>
  )
}

/* Interruptor Voz / Manual (mcSetModo) — la voz usa el dictado del teclado del teléfono. */
function ModeToggle() {
  const [voz, setVoz] = useState(false)
  const btn = (on: boolean) => `flex:1;padding:8px;border:none;border-radius:8px;font-size:0.8125rem;font-family:inherit;cursor:pointer;background:${on ? "#fff" : "transparent"};color:${on ? "var(--text)" : "var(--muted)"};${on ? "box-shadow:0 1px 4px rgba(20,15,35,.08);font-weight:500" : ""}`
  return (
    <>
      <div style={css("display:flex;background:rgba(20,15,35,.06);border-radius:10px;padding:3px;margin-bottom:8px")} role="group" aria-label="Cómo cargarlo">
        <button type="button" aria-pressed={voz} onClick={() => setVoz(true)} style={css(btn(voz))}>
          🎙️ Voz
        </button>
        <button type="button" aria-pressed={!voz} onClick={() => setVoz(false)} style={css(btn(!voz))}>
          ✍️ Manual
        </button>
      </div>
      {voz && (
        <div style={css("width:100%;background:rgba(83,74,183,.08);border:1px solid rgba(83,74,183,.25);border-radius:8px;padding:10px;font-size:0.8125rem;color:#534AB7;margin-bottom:8px;text-align:center")}>
          🎙️ Tocá un campo y usá el micrófono del teclado de tu celular para dictar.
        </div>
      )}
    </>
  )
}

function Buttons({ busy, onSave, onCancel }: { busy: boolean; onSave: () => void; onCancel: () => void }) {
  return (
    <div style={css("display:flex;gap:8px")}>
      <button type="button" className="btn b-grad" disabled={busy} onClick={onSave} style={css("font-size:0.9375rem")}>
        {busy ? "Guardando…" : "Guardar"}
      </button>
      <button type="button" className="btn b-out" disabled={busy} onClick={onCancel} style={css("font-size:0.9375rem")}>
        Cancelar
      </button>
    </div>
  )
}

/* ── Próximo turno (renderProximoTurno 5453) ── */
export function ProximoTurno({ turnos, quien }: { turnos: CircleItem[] | null; quien: string | null }) {
  const hoy = todayKey()
  const prox = (turnos ?? []).filter((t) => str(t.data.fecha) >= hoy && str(t.data.fecha)).sort((a, b) => str(a.data.fecha).localeCompare(str(b.data.fecha)))[0]
  if (!prox) return <div id="proximo-turno-card" style={css("padding:0 16px")} />
  const d = prox.data
  const faltan = Math.round((Date.parse(str(d.fecha) + "T00:00:00") - Date.parse(hoy + "T00:00:00")) / 86400000)
  const cuando = faltan === 0 ? "hoy" : faltan === 1 ? "mañana" : `en ${faltan} días`
  const tel = str(d.telefono).replace(/\D/g, "")
  return (
    <div id="proximo-turno-card" style={css("padding:0 16px")}>
      <div style={css("background:linear-gradient(135deg,rgba(184,131,42,.14),rgba(184,131,42,.04));border:1px solid rgba(184,131,42,.35);border-radius:12px;padding:16px;margin:12px 0 14px")}>
        <div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:6px")}>
          {/* #F0C060 del HTML queda a 1,6:1; mismo tono a ≥3:1. */}
          <span style={css("font-size:0.8125rem;font-weight:600;letter-spacing:.5px;color:#9A6B12")}>📅 PRÓXIMO TURNO{quien ? ` · ${quien}` : ""}</span>
          <span style={css("font-size:0.75rem;color:#9A6B12;background:rgba(184,131,42,.18);border-radius:6px;padding:2px 8px")}>{cuando}</span>
        </div>
        <div style={css("font-size:1.125rem;font-weight:500;color:var(--text);margin-bottom:2px")}>
          {str(d.medico) || "Turno médico"}
          {d.especialidad ? ` · ${str(d.especialidad)}` : ""}
        </div>
        <div style={css("font-size:0.9375rem;color:var(--muted)")}>
          {dmy(str(d.fecha))}
          {d.hora ? ` · ${str(d.hora)}hs` : ""}
          {d.direccion ? ` · 📍 ${str(d.direccion)}` : ""}
        </div>
        {tel && (
          <a href={`tel:${tel}`} style={css("display:inline-block;margin-top:10px;font-size:0.8125rem;color:#9A6B12;text-decoration:underline")}>
            📞 llamar al médico
          </a>
        )}
      </div>
    </div>
  )
}

/* ── Turnos médicos ── */
function TurnoForm({ state, medicos, item, yo, onDone }: { state: CircleItemsState; medicos: string[]; item?: CircleItem; yo: boolean; onDone: () => void }) {
  const toast = useToast()
  const [medico, setMedico] = useState(str(item?.data.medico))
  const [writing, setWriting] = useState(Boolean(item && !medicos.includes(str(item.data.medico))))
  const [esp, setEsp] = useState(str(item?.data.especialidad))
  const [fecha, setFecha] = useState(str(item?.data.fecha))
  const [hora, setHora] = useState(str(item?.data.hora))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function save() {
    if (!medico.trim()) return setError("Elegí o escribí el médico/a.")
    setBusy(true)
    try {
      await state.write(item ?? null, { ...(item?.data ?? {}), medico: medico.trim(), especialidad: esp, fecha: fecha || null, hora: hora || null })
      toast("Turno guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card c-dark" id={yo ? "form-turno-propio" : "form-turno-familiar"} style={css("margin-top:8px")}>
      <div style={css("font-size:0.9375rem;font-weight:500;margin-bottom:10px")}>{yo ? "Mi turno médico" : "Turno médico"}</div>
      {!yo && <ModeToggle />}
      <select className="inp" aria-label="Médico/a" value={writing ? "__otro__" : medico} onChange={(e) => (e.target.value === "__otro__" ? (setWriting(true), setMedico("")) : (setWriting(false), setMedico(e.target.value)))} style={css("margin-bottom:8px;color:var(--muted)")}>
        <option value="">Médico/a...</option>
        {medicos.map((m) => (
          <option key={m}>{m}</option>
        ))}
        <option value="__otro__">➕ nuevo / escribir</option>
      </select>
      {writing && <input className="inp" aria-label="Nombre del médico/a" placeholder="Nombre del médico/a" maxLength={200} value={medico} onChange={(e) => setMedico(e.target.value)} style={css("margin-bottom:8px")} />}
      <EspecialidadSelect value={esp} onChange={setEsp} id="tf-esp" />
      <div className="g2" style={css("margin-bottom:10px")}>
        <input className="inp" aria-label="Fecha del turno" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        <input className="inp" aria-label="Hora del turno" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
      </div>
      {error && (
        <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
          <div className="as">{error}</div>
        </div>
      )}
      <Buttons busy={busy} onSave={() => void save()} onCancel={onDone} />
    </div>
  )
}
function TurnoCard({ t, state }: { t: CircleItem; state: CircleItemsState }) {
  const toast = useToast()
  const [check, setCheck] = useState(false)
  const [ind, setInd] = useState("")
  const d = t.data
  const nombre = str(d.medico) || "Turno médico"
  const pasado = Boolean(d.fecha) && str(d.fecha) < todayKey()
  if (d.realizado)
    return (
      <div className="card c-dark" style={css("margin-bottom:8px")}>
        <div style={css("font-size:1rem;font-weight:500")}>
          {nombre}
          {d.especialidad ? ` · ${str(d.especialidad)}` : ""}
        </div>
        <div style={css("font-size:0.75rem;color:var(--muted)")}>{dmy(str(d.fecha))} · ✓ se realizó</div>
        {d.indicaciones ? <div style={css("font-size:0.8125rem;color:var(--rose-t);margin-top:6px")}>⚠️ {str(d.indicaciones)}</div> : null}
      </div>
    )
  return (
    <div className="card c-dark" style={css("margin-bottom:8px")}>
      <div style={css("font-size:1rem;font-weight:500")}>
        {nombre}
        {d.especialidad ? ` · ${str(d.especialidad)}` : ""}
      </div>
      <div style={css("font-size:0.75rem;color:var(--muted)")}>
        {dmy(str(d.fecha))}
        {d.hora ? ` · ${str(d.hora)}hs` : ""}
      </div>
      {pasado ? (
        <>
          <label style={css("display:flex;align-items:center;gap:8px;margin-top:8px;font-size:0.8125rem;color:var(--muted);cursor:pointer")}>
            <input type="checkbox" checked={check} onChange={(e) => setCheck(e.target.checked)} style={css("width:16px;height:16px;accent-color:var(--rose)")} />
            ✓ ya pasó, ¿se realizó y tuvo indicaciones?
          </label>
          {check && (
            <div style={css("margin-top:10px")}>
              <textarea className="inp" aria-label="Qué indicó el médico" placeholder="¿Qué indicó el médico? (opcional)" value={ind} maxLength={2000} onChange={(e) => setInd(e.target.value)} style={css("min-height:60px;resize:none;margin-bottom:8px")} />
              <button
                type="button"
                className="btn b-grad"
                style={css("padding:8px;font-size:0.8125rem")}
                onClick={() =>
                  state
                    .write(t, { ...t.data, realizado: true, indicaciones: ind.trim() })
                    .then(() => toast("Turno marcado como realizado"))
                    .catch((e) => toast((e as Error).message, "error"))
                }
              >
                Guardar
              </button>
            </div>
          )}
        </>
      ) : (
        <div style={css("font-size:0.75rem;color:var(--muted2);margin-top:6px")}>📅 próximo</div>
      )}
    </div>
  )
}
export function TurnosAcc({ state, medicos, yo, open, onToggle }: { state: CircleItemsState; medicos: string[]; yo: boolean; open: boolean; onToggle: (v?: boolean) => void }) {
  const [form, setForm] = useState(false)
  const list = [...(state.items ?? [])].sort((a, b) => str(b.data.fecha).localeCompare(str(a.data.fecha)))
  return (
    <Acc id="acc-turnos" label="turnos médicos 📅" familiar={false} open={open} onToggle={() => onToggle()}>
      <div id="turnos-medicos-lista">
        {state.error && <div style={css("font-size:0.875rem;color:var(--rose-t);padding:8px 0")}>{state.error}</div>}
        {state.items && list.length === 0 && <div style={css("font-size:0.9375rem;color:var(--muted2);padding:8px 0 10px")}>Todavía no cargaste turnos.</div>}
        {list.map((t) => (
          <TurnoCard key={t.id} t={t} state={state} />
        ))}
        {!form && (
          <button type="button" className="btn b-out" style={css("padding:9px;font-size:0.8125rem;margin-top:4px")} onClick={() => setForm(true)}>
            {yo ? "+ agregar mi turno" : "+ agregar turno médico"}
          </button>
        )}
      </div>
      {form && <TurnoForm state={state} medicos={medicos} yo={yo} onDone={() => setForm(false)} />}
    </Acc>
  )
}

/* ── Médicos del familiar ── */
function MedicoForm({ state, item, onDone }: { state: CircleItemsState; item?: CircleItem; onDone: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ nombre: str(item?.data.nombre), especialidad: str(item?.data.especialidad), telefono: str(item?.data.telefono), mail: str(item?.data.mail), direccion: str(item?.data.direccion) })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }))
  async function save() {
    if (!v.nombre.trim()) return setError("Escribí el nombre del médico/a.")
    setBusy(true)
    try {
      await state.write(item ?? null, v)
      toast("Médico guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card c-dark" id="form-medico" style={css("margin-bottom:8px")}>
      <div style={css("font-size:0.9375rem;font-weight:500;color:rgba(20,15,35,.7);margin-bottom:10px")}>{item ? "Editar médico del familiar" : "Nuevo médico del familiar"}</div>
      <ModeToggle />
      <input className="inp" aria-label="Nombre del médico/a" placeholder="Nombre del médico/a" maxLength={200} value={v.nombre} onChange={set("nombre")} style={css("margin-bottom:8px")} />
      <EspecialidadSelect value={v.especialidad} onChange={(x) => setV((y) => ({ ...y, especialidad: x }))} id="fm-esp" />
      <input className="inp" aria-label="Teléfono o WhatsApp" type="tel" placeholder="Teléfono / WhatsApp" maxLength={60} value={v.telefono} onChange={set("telefono")} style={css("margin-bottom:8px")} />
      <input className="inp" aria-label="Mail del médico" type="email" placeholder="Mail del médico (opcional)" maxLength={320} value={v.mail} onChange={set("mail")} style={css("margin-bottom:8px")} />
      <input className="inp" aria-label="Dirección" placeholder="Dirección / consultorio donde atiende (opcional)" maxLength={300} value={v.direccion} onChange={set("direccion")} style={css("margin-bottom:10px")} />
      {error && (
        <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
          <div className="as">{error}</div>
        </div>
      )}
      <Buttons busy={busy} onSave={() => void save()} onCancel={onDone} />
    </div>
  )
}
export function MedicosAcc({ state, open, onToggle }: { state: CircleItemsState; open: boolean; onToggle: (v?: boolean) => void }) {
  const toast = useToast()
  const [form, setForm] = useState(false)
  const [edit, setEdit] = useState<string | null>(null)
  const [remove, setRemove] = useState<string | null>(null)
  return (
    <Acc id="acc-medicos" label="médicos del familiar 🩺" open={open} onToggle={() => onToggle()}>
      <div id="medicos-lista">
        {state.items && state.items.length === 0 && <div style={css("padding:12px 0;font-size:0.9375rem;color:var(--muted)")}>Todavía no agregaste médicos del familiar. Usá + agregar médico para sumar uno.</div>}
        {state.items?.map((m) => {
          const d = m.data,
            tel = str(d.telefono).replace(/\D/g, "")
          if (edit === m.id) return <MedicoForm key={m.id} state={state} item={m} onDone={() => setEdit(null)} />
          return (
            <div className="card c-dark" style={css("margin-bottom:8px")} key={m.id}>
              <div style={css("display:flex;align-items:center;gap:10px")}>
                <div style={css("width:36px;height:36px;border-radius:50%;background:var(--blue-l);border:1px solid rgba(100,120,220,.3);display:flex;align-items:center;justify-content:center;font-size:1.1875rem;flex-shrink:0")} aria-hidden="true">
                  👩‍⚕️
                </div>
                <div style={css("flex:1;min-width:0")}>
                  <div style={css("font-size:1rem;font-weight:500;color:var(--text)")}>{str(d.nombre) || "Médico/a"}</div>
                  <div style={css("font-size:0.8125rem;color:rgba(20,15,35,.6)")}>{str(d.especialidad) || "Especialidad"}</div>
                  {d.telefono ? <div style={css("font-size:0.75rem;color:var(--muted);margin-top:2px")}>📞 {str(d.telefono)}</div> : null}
                  {d.mail ? <div style={css("font-size:0.75rem;color:var(--muted)")}>✉️ {str(d.mail)}</div> : null}
                  {d.direccion ? <div style={css("font-size:0.75rem;color:var(--muted)")}>📍 {str(d.direccion)}</div> : null}
                </div>
                <div style={css("display:flex;flex-direction:column;gap:6px;align-items:flex-end;flex-shrink:0")}>
                  {tel && (
                    <div style={css("display:flex;gap:6px")}>
                      <a href={`tel:${tel}`} aria-label="Llamar" style={css("width:30px;height:30px;border-radius:50%;background:rgba(60,160,100,.12);border:1px solid rgba(60,160,100,.2);display:flex;align-items:center;justify-content:center;text-decoration:none;font-size:1.0625rem")}>
                        📞
                      </a>
                      <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" style={css("width:30px;height:30px;border-radius:50%;background:rgba(60,180,60,.08);border:1px solid rgba(60,180,60,.2);display:flex;align-items:center;justify-content:center;text-decoration:none;font-size:1.0625rem")}>
                        💬
                      </a>
                    </div>
                  )}
                  <div style={css("display:flex;gap:4px")}>
                    <button type="button" onClick={() => setEdit(m.id)} style={css("background:rgba(83,74,183,.15);border:1px solid rgba(83,74,183,.3);border-radius:6px;color:#534AB7;font-size:0.75rem;cursor:pointer;padding:4px 8px;font-family:inherit")}>
                      ✏️ editar
                    </button>
                    <button type="button" aria-label={`Eliminar ${str(d.nombre)}`} onClick={() => setRemove(m.id)} style={css("background:rgba(163,45,45,.1);border:1px solid rgba(163,45,45,.25);border-radius:6px;color:#B23A3A;font-size:0.75rem;cursor:pointer;padding:4px 8px;font-family:inherit")}>
                      ✕
                    </button>
                  </div>
                </div>
              </div>
              {remove === m.id && (
                <div style={css("display:flex;gap:8px;align-items:center;margin-top:8px;font-size:0.8125rem;color:var(--muted)")}>
                  ¿Eliminar a {str(d.nombre)}?
                  <button
                    type="button"
                    className="pill-r"
                    style={css("border:none;cursor:pointer")}
                    onClick={() =>
                      state
                        .write(m, null, true)
                        .then(() => toast("Médico eliminado"))
                        .catch((e) => toast((e as Error).message, "error"))
                    }
                  >
                    sí, eliminar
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
      {form ? (
        <MedicoForm state={state} onDone={() => setForm(false)} />
      ) : (
        <button type="button" className="btn b-out" onClick={() => setForm(true)} style={css("font-size:0.9375rem;margin-top:4px;margin-bottom:4px")}>
          ➕ agregar médico
        </button>
      )}
    </Acc>
  )
}

/* ── Trámites y estudios ── */
const FREC = { unico: "Una vez", semanal: "Semanal", mensual: "Mensual", "2meses": "Cada 2 meses", "6meses": "Cada 6 meses", anual: "Anual" } as const
const FREC_DIAS: Record<string, number | null> = { unico: null, semanal: 7, mensual: 30, "2meses": 60, "6meses": 180, anual: 365 }
const TR_ICON: Record<string, string> = { tramite: "📋", estudio: "🔬", control: "📅" }
const ESTUDIOS = ["Análisis de sangre", "Análisis de orina", "Ecocardiograma", "Electrocardiograma", "Radiografía", "Tomografía", "Resonancia magnética", "Ecografía abdominal", "Ecografía pelviana", "Ecografía tiroidea", "Densitometría ósea", "Colonoscopía", "Endoscopía", "Mamografía", "PAP", "Otro"]
const INDICACIONES = [
  ["ayuno 6hs", "🚫 Ayuno 6hs"],
  ["ayuno 8hs", "🚫 Ayuno 8hs"],
  ["ayuno 12hs", "🚫 Ayuno 12hs"],
  ["no tomar medicación antes", "💊 Sin medicación previa"],
  ["vejiga llena", "💧 Vejiga llena"],
  ["otra", "✏️ Otra"],
] as const
function proxFecha(d: Record<string, unknown>) {
  const marcas = (Array.isArray(d.marcas) ? d.marcas : []) as string[]
  const dias = FREC_DIAS[str(d.frecuencia)]
  const last = [...marcas].sort().at(-1)
  if (!dias || !last) return str(d.fecha) || null
  const x = new Date(last + "T12:00:00")
  x.setDate(x.getDate() + dias)
  return x.toLocaleDateString("en-CA")
}
function TramiteForm({ state, onDone }: { state: CircleItemsState; onDone: () => void }) {
  const toast = useToast()
  const [v, setV] = useState({ tipo: "", subtipo: "", indicacion: "", nombre: "", fecha: "", frecuencia: "unico", destNom: "", destTel: "", destMail: "" })
  const [ind, setInd] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }))
  const chip = (on: boolean) => `padding:5px 10px;border-radius:6px;font-size:0.8125rem;font-family:inherit;cursor:pointer;background:${on ? "rgba(212,83,126,.18)" : "rgba(20,15,35,.06)"};border:1px solid ${on ? "rgba(212,83,126,.5)" : "rgba(20,15,35,.1)"};color:${on ? "#C2457F" : "var(--muted)"}`
  async function save() {
    if (!v.tipo) return setError("Elegí el tipo.")
    const nombre = v.nombre.trim() || (v.tipo === "estudio" ? v.subtipo || "Estudio médico" : v.tipo === "control" ? "Control / turno" : "Trámite")
    setBusy(true)
    try {
      await state.write(null, { ...v, nombre, indicacion: ind === "otra" ? v.indicacion : ind, fecha: v.fecha || null, marcas: [] })
      toast("Guardado")
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card c-dark" id="form-tramite" style={css("margin-bottom:8px")}>
      <div style={css("font-size:0.9375rem;font-weight:500;color:rgba(20,15,35,.7);margin-bottom:10px")}>Nuevo trámite / estudio</div>
      <ModeToggle />
      <div className="g2" style={css("margin-bottom:8px")}>
        <div>
          <label htmlFor="tr-tipo">Tipo</label>
          <select className="inp" id="tr-tipo" value={v.tipo} onChange={set("tipo")} style={css("color:var(--muted)")}>
            <option value="">Seleccionar...</option>
            <option value="tramite">📋 Trámite</option>
            <option value="estudio">🔬 Estudio médico</option>
            <option value="control">📅 Control / turno</option>
          </select>
        </div>
        <div>
          <label htmlFor="tr-fecha">Fecha del estudio</label>
          <input className="inp" id="tr-fecha" type="date" value={v.fecha} onChange={set("fecha")} />
        </div>
      </div>
      {v.tipo === "estudio" && (
        <div style={css("margin-bottom:8px")}>
          <label htmlFor="tr-subtipo">¿Qué tipo de estudio?</label>
          <select className="inp" id="tr-subtipo" value={v.subtipo} onChange={set("subtipo")} style={css("color:var(--muted);margin-bottom:8px")}>
            <option value="">Seleccionar estudio...</option>
            {ESTUDIOS.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
          <label>¿Tiene alguna indicación especial?</label>
          <div style={css("display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px")}>
            {INDICACIONES.map(([key, label]) => (
              <button type="button" key={key} aria-pressed={ind === key} onClick={() => setInd(ind === key ? "" : key)} style={css(chip(ind === key))}>
                {label}
              </button>
            ))}
          </div>
          {ind === "otra" && <input className="inp" aria-label="Indicación especial" placeholder="Describí la indicación especial..." maxLength={300} value={v.indicacion} onChange={set("indicacion")} style={css("margin-bottom:8px")} />}
        </div>
      )}
      <div className="field" style={css("margin-bottom:8px")}>
        <label htmlFor="tr-nombre">Nombre / descripción (opcional)</label>
        <input className="inp" id="tr-nombre" placeholder="ej: Renovar receta, control anual..." maxLength={300} value={v.nombre} onChange={set("nombre")} />
      </div>
      <div className="field" style={css("margin-bottom:8px")}>
        <label htmlFor="tr-frec">Frecuencia</label>
        <select className="inp" id="tr-frec" value={v.frecuencia} onChange={set("frecuencia")}>
          {Object.entries(FREC).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div className="field" style={css("margin-bottom:10px")}>
        <label>¿A quién avisar?</label>
        <div className="g2" style={css("margin-bottom:6px")}>
          <input className="inp" aria-label="Nombre de a quién avisar" placeholder="Nombre (opcional)" maxLength={120} value={v.destNom} onChange={set("destNom")} />
          <input className="inp" aria-label="WhatsApp de a quién avisar" type="tel" placeholder="WhatsApp (opcional)" maxLength={60} value={v.destTel} onChange={set("destTel")} />
        </div>
        <input className="inp" aria-label="Mail de a quién avisar" type="email" placeholder="Mail (opcional)" maxLength={320} value={v.destMail} onChange={set("destMail")} style={css("margin-top:4px")} />
      </div>
      {error && (
        <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
          <div className="as">{error}</div>
        </div>
      )}
      <Buttons busy={busy} onSave={() => void save()} onCancel={onDone} />
    </div>
  )
}
export function TramitesAcc({ state, open, onToggle }: { state: CircleItemsState; open: boolean; onToggle: (v?: boolean) => void }) {
  const toast = useToast()
  const [form, setForm] = useState(false)
  const hoy = todayKey()
  return (
    <Acc id="acc-tramites" label="trámites y estudios 📋" open={open} onToggle={() => onToggle()}>
      <div id="tramites-lista">
        {state.items && state.items.length === 0 && (
          <div className="card c-dark" style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:8px")}>
            Todavía no agregaste trámites ni estudios.
          </div>
        )}
        {state.items?.map((t) => {
          const d = t.data
          const marcas = (Array.isArray(d.marcas) ? d.marcas : []) as string[]
          const prox = proxFecha(d)
          const hecho = marcas.includes(hoy)
          const vence = Boolean(prox && prox <= hoy && !hecho)
          const share = str(d.destTel).replace(/\D/g, "")
          return (
            <div key={t.id} className="card c-dark" style={css(`margin-bottom:8px;${vence ? "border-color:rgba(196,83,126,.4)" : ""}`)}>
              <div style={css("display:flex;align-items:center;gap:10px;margin-bottom:4px")}>
                <button
                  type="button"
                  aria-pressed={hecho}
                  aria-label={hecho ? `${str(d.nombre)}: hecho hoy` : `Marcar ${str(d.nombre)} como hecho hoy`}
                  onClick={() =>
                    state
                      .write(t, { ...d, marcas: hecho ? marcas.filter((m) => m !== hoy) : [...marcas, hoy] })
                      .then(() => toast(hecho ? "Marca de hoy quitada" : "Marcado como hecho hoy"))
                      .catch((e) => toast((e as Error).message, "error"))
                  }
                  style={css(`width:26px;height:26px;border-radius:50%;border:2px solid ${hecho ? "var(--green-t)" : "var(--border)"};background:${hecho ? "rgba(60,180,100,.18)" : "transparent"};display:flex;align-items:center;justify-content:center;font-size:1rem;cursor:pointer;flex-shrink:0;padding:0;color:var(--green-t)`)}
                >
                  {hecho ? "✓" : ""}
                </button>
                <div style={css("flex:1")}>
                  <div style={css("font-size:0.9375rem;font-weight:500;color:var(--text)")}>
                    {TR_ICON[str(d.tipo)] ?? "📋"} {str(d.nombre)}
                  </div>
                  <div style={css(`font-size:0.75rem;color:${vence ? "var(--rose-t)" : "var(--muted)"}`)}>
                    {prox ? `📅 ${dmy(prox)}` : "sin fecha"}
                    {d.frecuencia !== "unico" ? ` · 🔁 ${FREC[str(d.frecuencia) as keyof typeof FREC] ?? ""}` : ""}
                    {vence ? " ⚠️" : ""}
                  </div>
                  {d.indicacion ? <div style={css("font-size:0.75rem;color:var(--muted)")}>{str(d.indicacion)}</div> : null}
                </div>
                {d.destNom ? <div style={css("font-size:0.6875rem;color:var(--muted)")}>→ {str(d.destNom)}</div> : null}
              </div>
              {(share || str(d.destMail)) && (
                <a
                  href={share ? `https://wa.me/${share}?text=${encodeURIComponent(`Recordatorio: ${str(d.nombre)}${prox ? ` · ${dmy(prox)}` : ""}`)}` : `mailto:${str(d.destMail)}?subject=${encodeURIComponent(`Recordatorio: ${str(d.nombre)}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  style={css("font-size:0.75rem;color:var(--blue-t);cursor:pointer;margin-top:4px;display:inline-block;text-decoration:none")}
                >
                  📤 Enviar recordatorio
                </a>
              )}
            </div>
          )
        })}
      </div>
      {form ? (
        <TramiteForm state={state} onDone={() => setForm(false)} />
      ) : (
        <button type="button" className="btn b-out" onClick={() => setForm(true)} style={css("font-size:0.9375rem;margin-top:4px;margin-bottom:4px")}>
          ➕ agregar trámite o estudio
        </button>
      )}
    </Acc>
  )
}
