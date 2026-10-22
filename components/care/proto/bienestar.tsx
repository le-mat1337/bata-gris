/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { wellbeingListSchema, type Checkin, type WellbeingContext, type WellbeingEntry } from "@/lib/care/wellbeing"
import type { PersonalProfile } from "@/lib/care/quick-items"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { css } from "./css"
import { useToast } from "./shell"
import { checkinScore } from "./own-wellbeing"
import { deviceZone } from "./use-follow"
import type { PersonalProfileState } from "./profile"

/* sc-bienestar (cuidador.html 2200–2440) sobre el espacio privado de CU-09 y el perfil personal. */
const Q: { key: keyof Omit<Checkin, "activity">; title: string; opts: [string, string][]; last?: boolean }[] = [
  { key: "sleep", title: "¿Cómo dormiste anoche?", opts: [["very_bad", "muy mal"], ["bad", "mal"], ["fair", "regular"], ["good", "bien"]] },
  { key: "feeling", title: "¿Cómo estás emocionalmente?", opts: [["exhausted", "agotada"], ["sad", "triste"], ["good", "bien"], ["very_good", "muy bien"]] },
  { key: "ownTime", title: "¿Tuviste un momento para vos hoy?", opts: [["yes", "✅ sí"], ["no", "❌ no"]] },
  { key: "overwhelmed", title: "¿Sentiste que hoy no dabas más?", opts: [["much", "sí, bastante"], ["little", "un poco"], ["no", "no"]], last: true },
]
const label = (k: keyof Omit<Checkin, "activity">, v: string) => Q.find((q) => q.key === k)?.opts.find(([x]) => x === v)?.[1] ?? v
const DIAS = ["D", "L", "M", "M", "J", "V", "S"]
const SLEEP_COLOR: Record<Checkin["sleep"], string> = { very_bad: "#C4537E", bad: "#C4537E", fair: "#B8832A", good: "#3CA064" }
// Mismo tono a ≥3:1 donde el HTML usa #F0C060 para texto.
const AMBER = "#9A6B12"

function Opts({ value, options, onPick, labelId, disabled }: { value: string | null | undefined; options: [string, string][]; onPick: (v: string) => void; labelId?: string; disabled?: boolean }) {
  return (
    <div className="opts" role="radiogroup" aria-labelledby={labelId}>
      {options.map(([v, l]) => (
        <button type="button" key={v} role="radio" aria-checked={value === v} disabled={disabled} className={`opt${value === v ? " sel" : ""}`} onClick={() => onPick(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}
function Card({ id, children, style = "margin-bottom:8px" }: { id?: string; children: ReactNode; style?: string }) {
  return (
    <div className="card" id={id} style={css(style)}>
      {children}
    </div>
  )
}
const qTitle = "font-size:0.9375rem;font-weight:500;margin-bottom:8px;color:rgba(20,15,35,.75)"

function Honest({ open, title, text, onClose }: { open: boolean; title: string; text: string; onClose: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent className="care-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription style={css("white-space:pre-line")}>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>Entendido</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function Bienestar({ context, enabled, profile, onContext }: { context: WellbeingContext; enabled: boolean; profile: PersonalProfileState; onContext: () => Promise<void> }) {
  const toast = useToast()
  const [entries, setEntries] = useState<WellbeingEntry[] | null>(null)
  const [previous, setPrevious] = useState<WellbeingEntry[]>([])
  const [draft, setDraft] = useState<Partial<Checkin>>({})
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [zone, setZone] = useState(deviceZone())
  const [sos, setSos] = useState<"" | "now" | "turno">("")
  const today = context.today
  const load = useCallback(async () => {
    if (!today) {
      setEntries([])
      return
    }
    try {
      const prevDay = new Date(Date.parse(today + "T12:00:00Z") - 7 * 86400000).toISOString().slice(0, 10)
      const [a, b] = await Promise.all([
        fetch(`/api/care/wellbeing?view=checkin&to=${today}`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`/api/care/wellbeing?view=checkin&to=${prevDay}`, { cache: "no-store" }).then((r) => r.json()),
      ])
      setEntries(wellbeingListSchema.parse(a).items.filter((e) => e.kind === "checkin").sort((x, y) => x.day.localeCompare(y.day)))
      setPrevious(wellbeingListSchema.parse(b).items.filter((e) => e.kind === "checkin"))
    } catch {
      setError("No pudimos consultar tus registros. Reintentá.")
    }
  }, [today])
  useEffect(() => {
    if (enabled) void Promise.resolve().then(load)
  }, [enabled, load])
  const todayEntry = entries?.find((e) => e.day === today) ?? null
  const showForm = !todayEntry || editing
  const hist = (entries ?? []).slice(-7)
  const checks = hist.map((e) => e.content as Checkin)
  const s = checkinScore(hist)

  async function post(body: unknown) {
    const r = await fetch("/api/care/wellbeing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw Error(d.error || "No pudimos guardar. Reintentá.")
    return d
  }
  async function saveZone() {
    setBusy(true)
    try {
      await post({ action: "zone", operationId: crypto.randomUUID(), reviewed: true, expectedVersion: context.zoneVersion, zone })
      await onContext()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function prepare() {
    if (!draft.sleep || !draft.feeling || !draft.ownTime || !draft.overwhelmed) {
      setError("Respondé las cuatro preguntas.")
      return
    }
    setError("")
    setConfirm(true)
  }
  async function save() {
    const content: Checkin = { sleep: draft.sleep!, feeling: draft.feeling!, ownTime: draft.ownTime!, overwhelmed: draft.overwhelmed!, activity: draft.ownTime === "yes" && draft.activity?.trim() ? draft.activity.trim() : null }
    setBusy(true)
    try {
      if (todayEntry) await post({ action: "checkin_correct", operationId: crypto.randomUUID(), reviewed: true, id: todayEntry.id, expectedVersion: todayEntry.version, content })
      else await post({ action: "checkin_create", operationId: crypto.randomUUID(), reviewed: true, id: crypto.randomUUID(), expectedVersion: 0, zoneVersion: context.zoneVersion, referenceDay: today, day: today, content })
      toast("Check-in guardado")
      setConfirm(false)
      setEditing(false)
      setDraft({})
      await load()
    } catch (e) {
      setError((e as Error).message)
      setConfirm(false)
    } finally {
      setBusy(false)
    }
  }

  // ciAgente (9425): lectura del patrón de los últimos días, sin puntajes de desempeño.
  const agente = (() => {
    if (checks.length < 3) return null
    const prev = checkinScore(previous)
    let tend = ""
    if (prev && previous.length >= 3 && s) {
      const diff = s.score - prev.score
      tend = diff >= 8 ? `📈 Venís mejor que la semana pasada (subió ${diff} puntos). ` : diff <= -8 ? `📉 Esta semana viene más floja que la anterior (bajó ${Math.abs(diff)} puntos). ` : "➡️ Similar a la semana pasada. "
    }
    const malSueno = checks.filter((c) => c.sleep === "bad" || c.sleep === "very_bad").length
    const bajoAnimo = checks.filter((c) => c.feeling === "exhausted" || c.feeling === "sad").length
    const sinTiempo = checks.filter((c) => c.ownTime !== "yes").length
    const agot = checks.filter((c) => c.overwhelmed === "much").length
    const agotLeve = checks.filter((c) => c.overwhelmed === "little").length
    let racha = 0
    for (let i = checks.length - 1; i >= 0 && checks[i].overwhelmed === "much"; i--) racha++
    const senales = [malSueno >= 3, bajoAnimo >= 3, sinTiempo >= 5, agot >= 3].filter(Boolean).length
    let msg = "",
      cta: [string, string] | null = null
    if (racha >= 3) {
      msg = `${tend}Hace ${racha} días seguidos que sentís que no das más, y además venís durmiendo poco. Esto suele acumularse — no es que estés fallando en algo, es que hace mucho que no parás. Te sugerimos hablar con alguien: tu red, o un profesional.`
      cta = ["Ver mi red de apoyo →", "/cuidado/red"]
    } else if (senales >= 3) {
      msg = `${tend}Esta semana se juntaron varias señales: poco sueño, ánimo bajo y casi nada de tiempo propio. Es un buen momento para bajar un cambio, aunque sea un ratito hoy.`
      cta = ["Ver algo para vos ahora →", "/cuidado/para-vos"]
    } else if (malSueno >= 3) {
      msg = `${tend}Dormiste mal ${malSueno} de los últimos ${checks.length} días. El sueño es la base — cuando falta, todo lo demás cuesta más.`
      cta = ["Ver un ejercicio de 2 minutos →", "/cuidado/para-vos"]
    } else if (agot + agotLeve >= 4) {
      msg = `${tend}Notamos que varios días sentiste que no dabas más. Tiene sentido — cuidar a alguien es mucho, incluso cuando parece "normal".`
      cta = ["Ver mi red de apoyo →", "/cuidado/red"]
    } else if (sinTiempo >= 5) msg = `${tend}Casi no tuviste tiempo para vos esta semana (solo ${checks.length - sinTiempo} de ${checks.length} días). Ese tiempo no es un lujo, es parte de poder sostener el cuidado.`
    else msg = `${tend}Venís sosteniendo bastante bien tu propio cuidado esta semana. Seguí así.`
    const gustos = profile.data?.gustos ?? []
    if (gustos.length && (senales >= 1 || malSueno >= 2 || agot + agotLeve >= 2)) {
      const hechos = new Set(checks.map((c) => c.activity?.toLowerCase()).filter(Boolean))
      const g = gustos.find((x) => !hechos.has(x.replace(/^[^\s]+\s/, "").toLowerCase())) ?? gustos[0]
      msg += ` Vos habías dicho que te gusta ${g.replace(/^[^\s]+\s/, "")} — aunque sean 10 minutos, puede ser un buen momento para volver a eso.`
    }
    return { msg, cta }
  })()
  let rachaSueno = 0
  for (let i = checks.length - 1; i >= 0 && (checks[i].sleep === "bad" || checks[i].sleep === "very_bad"); i--) rachaSueno++
  const avgFeel = s?.feel ?? null
  const sosTitle = !checks.length ? "🆘 ¿Tenés a alguien con quién hablar?" : avgFeel !== null && avgFeel < 30 ? "🆘 Tu ánimo viene mal" : "🆘 ¿Tenés a alguien con quién hablar?"
  const sosSub = !checks.length ? "Si no, te sugerimos que lo hagas. Acá también estamos." : avgFeel !== null && avgFeel < 30 ? "¿Tenés a alguien con quién hablar? Si no, te sugerimos que lo hagas." : "Si lo necesitás en algún momento, no un bot. Una persona real."
  const meter = (name: string, val: string, pct: number, color: string, fill: string) => (
    <div className="meter" key={name}>
      <div className="m-row">
        <span className="m-name">{name}</span>
        <span className="m-val" style={{ color }}>
          {val}
        </span>
      </div>
      <div className="m-track">
        <div className="m-fill" style={{ width: `${pct}%`, background: fill }} />
      </div>
    </div>
  )
  // Sueño: regular=60, bien=90; ánimo: bien=70. El corte en 65 nombra cada respuesta como se eligió.
  const lvl = (v: number, a: string, b: string, c: string) => (v < 30 ? a : v < 65 ? b : c)
  const col = (v: number) => (v < 30 ? "var(--rose-t)" : v < 65 ? AMBER : "var(--green-t)")
  const fill = (v: number) => (v < 30 ? "var(--rose)" : v < 65 ? "#B8832A" : "#3CA064")
  const red = profile.data?.cuidadoDividido
  // «tu semana»: barras por día con el puntaje del check-in de ese día (sin datos, barra vacía).
  const week = today
    ? Array.from({ length: 7 }, (_, i) => {
        const d = new Date(Date.parse(today + "T12:00:00Z") - (6 - i) * 86400000).toISOString().slice(0, 10)
        const e = entries?.find((x) => x.day === d)
        const sc = e ? checkinScore([e])?.score ?? 0 : 0
        return { d, sc, has: Boolean(e), label: ["do", "lu", "ma", "mi", "ju", "vi", "sá"][new Date(d + "T12:00:00Z").getUTCDay()] }
      })
    : []
  const withData = week.filter((w) => w.has)
  const best = withData.length >= 2 ? [...withData].sort((a, b) => b.sc - a.sc)[0] : null
  const worst = withData.length >= 2 ? [...withData].sort((a, b) => a.sc - b.sc)[0] : null
  const dayName = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-AR", { weekday: "long", timeZone: "UTC" })

  return (
    <div className="scroll">
      <ProfileIntro profile={profile} />
      <div className="gap" id="tramites-cuidador-wrap">
        <div className="slabel">tus recordatorios 🤍</div>
        <div id="tramites-cuidador-lista">
          <div className="card c-dark" style={css("font-size:0.8125rem;color:var(--muted)")}>
            Todavía no tenés recordatorios propios.
          </div>
        </div>
      </div>
      {!context.zone && (
        <div className="card c-rose" style={css("margin:12px 0")}>
          <div style={css("font-size:0.9375rem;font-weight:500;margin-bottom:6px")}>Antes de tu primer check-in</div>
          <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:8px")}>Confirmá tu zona horaria para que cada registro quede en el día correcto.</div>
          <select className="inp" aria-label="Zona horaria" value={zone} onChange={(e) => setZone(e.target.value)} style={css("margin-bottom:8px")}>
            {[...new Set([deviceZone(), "America/Argentina/Buenos_Aires", "America/Mexico_City", "Europe/Madrid"])].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
          <button type="button" className="btn b-grad" disabled={busy} onClick={() => void saveZone()} style={css("font-size:0.9375rem")}>
            Confirmar zona
          </button>
        </div>
      )}
      {context.zone && showForm && (
        <div id="ci-form">
          <div className="slabel">check-in de hoy · 60 segundos</div>
          <CheckinVoice />
          {Q.map((q) => (
            <Card key={q.key} style={q.last ? "margin-bottom:10px" : "margin-bottom:8px"}>
              <div style={css(qTitle)} id={`ci-q-${q.key}`}>
                {q.title}
              </div>
              <Opts value={draft[q.key] as string | undefined} options={q.opts} labelId={`ci-q-${q.key}`} disabled={confirm || busy} onPick={(v) => setDraft((d) => ({ ...d, [q.key]: v, ...(q.key === "ownTime" && v !== "yes" ? { activity: null } : {}) }))} />
              {q.key === "ownTime" && draft.ownTime === "yes" && (
                <div id="ci-actividad-wrap" style={css("margin-top:10px;padding-top:10px;border-top:1px solid rgba(20,15,35,.08)")}>
                  <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:8px")}>¿Qué hiciste? (opcional, pero nos ayuda a recomendarte mejor)</div>
                  {(profile.data?.gustos ?? []).length > 0 && (
                    <div className="opts" id="ci-actividad-opts">
                      {(profile.data?.gustos ?? []).map((g) => {
                        const v = g.replace(/^[^\s]+\s/, "")
                        return (
                          <button type="button" key={g} className={`opt${draft.activity === v ? " sel" : ""}`} aria-pressed={draft.activity === v} onClick={() => setDraft((d) => ({ ...d, activity: d.activity === v ? null : v }))}>
                            {g}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  <input className="inp" id="ci-actividad-otra" aria-label="Otra cosa que hiciste" placeholder="Otra cosa que hiciste..." maxLength={300} value={draft.activity ?? ""} onChange={(e) => setDraft((d) => ({ ...d, activity: e.target.value }))} style={css("margin-top:8px;font-size:0.875rem")} />
                </div>
              )}
            </Card>
          ))}
          {error && (
            <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
              <div className="as">{error}</div>
            </div>
          )}
          {confirm && (
            <div className="abar a-green" style={css("margin-bottom:8px")}>
              <div>
                <div className="at" style={css("color:var(--green-t)")}>Confirmá tu check-in de hoy</div>
                <div className="as">Solo vos lo ves. No se comparte con tu familia ni con el médico.</div>
              </div>
            </div>
          )}
          {confirm ? (
            <div className="g2">
              <button type="button" className="btn b-grad" disabled={busy} onClick={() => void save()}>
                {busy ? "Guardando…" : "Confirmar"}
              </button>
              <button type="button" className="btn b-out" disabled={busy} onClick={() => setConfirm(false)}>
                Corregir
              </button>
            </div>
          ) : (
            <button type="button" className="btn b-grad" disabled={!enabled} onClick={prepare}>
              Guardar check-in
            </button>
          )}
        </div>
      )}
      {todayEntry && !editing && (
        <div id="ci-ok" style={css("margin-bottom:4px")}>
          <div className="abar a-green">
            <div>
              <div className="at" style={css("color:var(--green-t)")}>
                ✓ Check-in de hoy guardado
              </div>
              <div className="as" id="ci-ok-resumen">
                Dormiste &quot;{label("sleep", (todayEntry.content as Checkin).sleep)}&quot;, te sentís &quot;{label("feeling", (todayEntry.content as Checkin).feeling)}&quot;. Lo registramos.
              </div>
            </div>
          </div>
          <div style={css("text-align:right;margin-top:4px")}>
            <button
              type="button"
              onClick={() => {
                setDraft({ ...(todayEntry.content as Checkin) })
                setEditing(true)
              }}
              style={css("font-size:0.75rem;color:var(--muted);cursor:pointer;text-decoration:underline;background:none;border:none;padding:0")}
            >
              editar respuesta de hoy
            </button>
          </div>
        </div>
      )}
      <div className="gap">
        <div className="slabel">tus últimos días</div>
        <div className="card" id="ci-historial" style={css("display:flex;gap:6px;justify-content:space-between")}>
          {hist.length === 0 ? (
            <div style={css("font-size:0.8125rem;color:var(--muted);width:100%;text-align:center")}>Todavía no hay check-ins. ¡Arrancá hoy!</div>
          ) : (
            hist.map((e) => {
              const c = e.content as Checkin
              return (
                <div key={e.id} style={css("flex:1;text-align:center")} aria-label={`${e.day}: durmió ${label("sleep", c.sleep)}${c.ownTime === "yes" ? ", tuvo un momento para sí" : ""}`}>
                  <div style={{ ...css("width:22px;height:22px;border-radius:50%;opacity:.85;margin:0 auto 4px;display:flex;align-items:center;justify-content:center;font-size:0.75rem"), background: SLEEP_COLOR[c.sleep] }}>{c.ownTime === "yes" ? "✓" : ""}</div>
                  <div style={css("font-size:0.6875rem;color:var(--muted)")}>{DIAS[new Date(e.day + "T12:00:00Z").getUTCDay()]}</div>
                </div>
              )
            })
          )}
        </div>
        {agente && (
          <div id="ci-agente-wrap" style={css("margin-top:10px")}>
            <div className="card c-blue" style={css("display:flex;gap:10px;align-items:flex-start")}>
              <div style={css("font-size:1.375rem")} aria-hidden="true">
                🤖
              </div>
              <div style={css("flex:1")}>
                <div style={css("font-size:0.75rem;text-transform:uppercase;letter-spacing:.06em;color:var(--blue-t);margin-bottom:4px")}>lo que notamos esta semana</div>
                <div id="ci-agente-msg" style={css("font-size:0.9375rem;color:rgba(20,15,35,.85);line-height:1.5")}>
                  {agente.msg}
                </div>
                {agente.cta && (
                  <a className="btn b-out" href={agente.cta[1]} style={css("margin-top:10px;padding:8px;font-size:0.8125rem;display:block;text-align:center;text-decoration:none")}>
                    {agente.cta[0]}
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="gap">
        <div className="slabel">tus indicadores</div>
        <div className="card" id="ci-indicadores">
          {s ? (
            <>
              {meter("sueño", lvl(s.sleep, "mal", "regular", "bien"), s.sleep, col(s.sleep), fill(s.sleep))}
              {meter("tiempo libre", lvl(s.own, "muy poco", "poco", "activo"), s.own, col(s.own), fill(s.own))}
              {meter("estado emocional", lvl(s.feel, "agotada", "regular", "bien"), s.feel, col(s.feel), fill(s.feel))}
            </>
          ) : (
            <>
              {meter("sueño", "sin datos", 0, "var(--rose-t)", "var(--rose)")}
              {meter("tiempo libre", "sin datos", 0, AMBER, "#B8832A")}
              {meter("estado emocional", "sin datos", 0, AMBER, "#B8832A")}
            </>
          )}
          {meter("red de apoyo", red === "si" ? "activa" : red === "no" ? "cuidás sola/o" : "sin datos", red === "si" ? 70 : red === "no" ? 20 : 0, red === "si" ? "var(--green-t)" : red === "no" ? AMBER : "var(--muted)", red === "si" ? "#3CA064" : "#B8832A")}
        </div>
      </div>
      {rachaSueno >= 3 && (
        <div className="gap" id="ci-alerta-wrap">
          <div className="abar a-rose">
            <div>
              <div className="at" style={css("color:var(--rose-t)")}>
                ⚠️ Señal de alerta
              </div>
              <div className="as" id="ci-alerta-txt">
                Llevás {rachaSueno} días seguidos durmiendo mal. Tu cuerpo también necesita cuidado.
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="gap">
        <div style={css("background:#2A0A0A;border:1px solid rgba(196,83,126,.3);border-radius:var(--r);padding:15px;position:relative;overflow:hidden")}>
          <div style={css("position:absolute;inset:0;background:radial-gradient(ellipse at 100% 0%,rgba(196,83,126,.15) 0%,transparent 60%);pointer-events:none")} />
          <div style={css("position:relative")}>
            <div id="sos-titulo" style={css("font-size:1rem;font-weight:500;margin-bottom:3px;color:#F2EDF7")}>
              {sosTitle}
            </div>
            <div id="sos-sub" style={css("font-size:0.8125rem;color:rgba(242,237,247,.65);margin-bottom:10px")}>
              {sosSub}
            </div>
            <button type="button" className="btn b-grad" onClick={() => setSos("now")} style={css("margin-bottom:8px")}>
              Necesito hablar con alguien ahora
            </button>
            <button type="button" className="btn b-out" onClick={() => setSos("turno")} style={css("font-size:0.9375rem;color:rgba(242,237,247,.85);border-color:rgba(242,237,247,.3)")}>
              Que me ayuden a conseguir un turno con un profesional
            </button>
          </div>
        </div>
      </div>
      <Honest
        open={sos === "now"}
        title="Hablar con alguien ahora"
        text={"Si estás en peligro o sentís que podés hacerte daño, llamá ya al servicio de emergencias de tu zona (en Argentina, 911).\n\nSi podés, escribile o llamá ahora a alguien de confianza y contale cómo estás.\n\nBata Gris todavía no tiene atención humana en vivo."}
        onClose={() => setSos("")}
      />
      <Honest
        open={sos === "turno"}
        title="Un turno con un profesional"
        text={"Por ahora Bata Gris no gestiona turnos. Podés pedirlo a tu médico/a de cabecera o a tu obra social; abajo podés guardar sus datos para tenerlos a mano."}
        onClose={() => setSos("")}
      />
      <SaludPropia profile={profile} />
      <div className="gap">
        <div className="slabel">tu semana</div>
        <div className="card">
          <div className="wchart" aria-label="Cómo estuviste cada día de la última semana">
            {week.map((w) => (
              <div className="wb-w" key={w.d}>
                <div className="wb-t">
                  <div className="wb" style={{ height: `${w.has ? Math.max(6, w.sc) : 0}%`, background: w.sc < 40 ? "var(--rose)" : w.sc < 70 ? "#B8832A" : "var(--blue)" }} />
                </div>
                <span className="wb-d">{w.label}</span>
              </div>
            ))}
          </div>
          <div className="insight">
            <div className="ins-l">insight de la semana</div>
            <div className="ins-t">
              {best && worst && best.d !== worst.d
                ? `Tu mejor día fue el ${dayName(best.d)} y el más difícil, el ${dayName(worst.d)}. Fijate qué cambió entre uno y otro.`
                : "Con al menos dos check-ins en la semana vas a ver acá cómo cambia tu ánimo."}
            </div>
          </div>
        </div>
      </div>
      <Ingresos profile={profile} />
      <TestCuidar profile={profile} />
    </div>
  )
}

/* Interruptor Voz / Manual del check-in: el dictado privado no está disponible (CU-09). */
function CheckinVoice() {
  const [voz, setVoz] = useState(true)
  const [hint, setHint] = useState(false)
  const btn = (on: boolean) => `flex:1;padding:8px;border:none;border-radius:8px;font-size:0.8125rem;font-family:inherit;cursor:pointer;background:${on ? "#fff" : "transparent"};color:${on ? "var(--text)" : "var(--muted)"};${on ? "box-shadow:0 1px 4px rgba(20,15,35,.08);font-weight:500" : ""}`
  return (
    <>
      <div id="ci-modo-toggle" style={css("display:flex;background:rgba(20,15,35,.06);border-radius:10px;padding:3px;margin-bottom:8px")} role="group" aria-label="Cómo responder">
        <button type="button" aria-pressed={voz} onClick={() => setVoz(true)} style={css(btn(voz))}>
          🎙️ Voz
        </button>
        <button type="button" aria-pressed={!voz} onClick={() => setVoz(false)} style={css(btn(!voz))}>
          ✍️ Manual
        </button>
      </div>
      {voz && <button type="button" id="ci-voz-btn" onClick={() => setHint(true)} style={css("width:100%;background:rgba(83,74,183,.08);border:1px solid rgba(83,74,183,.25);border-radius:8px;padding:10px;font-size:0.8125rem;color:#534AB7;cursor:pointer;font-family:inherit;margin-bottom:10px;display:flex;align-items:center;justify-content:center;gap:6px")}>
        🎙️ Contar cómo estuvo tu día
      </button>}
      {voz && hint && (
        <div style={css("font-size:0.8125rem;color:var(--muted);margin:-4px 0 10px;text-align:center")}>
          Para cuidar tu privacidad, tu voz no sale de tu teléfono: tocá las opciones o dictá con el micrófono del teclado.
        </div>
      )}
    </>
  )
}

/* bi-perfil-wrap: «antes de empezar, contanos un poco de vos» (solo si falta completar). */
function ProfileIntro({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const d = profile.data
  const [v, setV] = useState({ nacimiento: "", genero: "", cuidadoDividido: "" as "" | "si" | "no" })
  if (!d || (d.genero && d.cuidadoDividido)) return null
  return (
    <div id="bi-perfil-wrap" style={css("margin-bottom:4px")}>
      <div style={css("background:rgba(20,15,35,.06);border:1px solid rgba(20,15,35,.15);border-radius:10px;padding:10px 14px;margin-bottom:12px;display:flex;align-items:center;gap:10px")}>
        <div style={css("font-size:1.3125rem")} aria-hidden="true">
          🤍
        </div>
        <div style={css("font-size:0.9375rem;font-weight:500;color:rgba(20,15,35,.7)")}>Estos son tus datos · la persona que cuida</div>
      </div>
      <div className="slabel">antes de empezar, contanos un poco de vos</div>
      <div className="card c-rose" style={css("margin-bottom:10px")}>
        <div className="g2" style={css("margin-bottom:8px")}>
          <div>
            <label htmlFor="sp-nacimiento">Tu fecha de nacimiento</label>
            <input className="inp" id="sp-nacimiento" type="date" value={v.nacimiento || d.nacimiento || ""} onChange={(e) => setV((x) => ({ ...x, nacimiento: e.target.value }))} />
          </div>
          <div>
            <label htmlFor="sp-genero">Género</label>
            <select className="inp" id="sp-genero" value={v.genero || d.genero || ""} onChange={(e) => setV((x) => ({ ...x, genero: e.target.value }))}>
              <option value="">Seleccionar...</option>
              {["Femenino", "Masculino", "No binario", "Prefiero no decir"].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={css("margin-bottom:8px")}>
          <label id="sp-dividido">¿Tu cuidado es dividido?</label>
          <Opts
            value={v.cuidadoDividido || d.cuidadoDividido}
            labelId="sp-dividido"
            options={[
              ["si", "sí"],
              ["no", "no, cuido sola/o"],
            ]}
            onPick={(x) => setV((y) => ({ ...y, cuidadoDividido: x as "si" | "no" }))}
          />
        </div>
        <button
          type="button"
          className="btn b-grad"
          style={css("font-size:0.9375rem")}
          onClick={() =>
            profile
              .save({ nacimiento: v.nacimiento || d.nacimiento || null, genero: v.genero || d.genero || null, cuidadoDividido: (v.cuidadoDividido || d.cuidadoDividido || null) as "si" | "no" | null })
              .then(() => toast("Datos guardados"))
              .catch((e) => toast((e as Error).message, "error"))
          }
        >
          Guardar y continuar
        </button>
      </div>
    </div>
  )
}

/* «📋 tu salud también importa» (ms1–ms5, ms-res, médico de cabecera). */
type Salud = NonNullable<PersonalProfile["salud"]>
function SaludPropia({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const s: Salud = profile.data?.salud ?? {}
  const set = (patch: Partial<Salud>) =>
    profile.save({ salud: { ...s, ...patch } }).catch((e) => toast((e as Error).message, "error"))
  const show2 = Boolean(s.sueno && (!["menos de 4h", "4-5h"].includes(s.sueno) || s.lectura))
  const show3 = show2 && Boolean(s.consulta)
  const show4 = show3 && Boolean(s.presion)
  const show5 = show4 && Boolean(s.hobbyFrecuencia)
  const done = show5 && Boolean(s.actividades)
  const toggle = (list: string[] | undefined, v: string) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v])
  return (
    <div className="gap">
      <div className="slabel">📋 tu salud también importa</div>
      <div style={css("background:linear-gradient(135deg,#1A0818,#0E0510);border:1px solid rgba(196,83,126,.2);border-radius:var(--r);padding:16px;margin-bottom:10px")}>
        <div style={css("font-size:1.3125rem;font-weight:500;color:#F2EDF7;line-height:1.3;margin-bottom:6px")}>
          Sin vos bien,
          <br />
          esto no anda.
        </div>
        <div style={css("font-size:0.9375rem;color:rgba(242,237,247,.65);line-height:1.5")}>Respondé unas preguntas sobre vos. Tardás 2 minutos.</div>
      </div>
      <Card id="ms1">
        <div style={css("font-size:0.75rem;color:var(--muted);margin-bottom:8px")}>Empecemos 💤</div>
        <div style={css(qTitle)} id="ms1-q">
          ¿Cuántas horas dormís por noche?
        </div>
        <Opts value={s.sueno} labelId="ms1-q" options={[["menos de 4h", "menos de 4h"], ["4-5h", "4 a 5h"], ["6-7h", "6 a 7h"], ["8h+", "8h o más"]]} onPick={(v) => void set({ sueno: v })} />
      </Card>
      {s.sueno && ["menos de 4h", "4-5h"].includes(s.sueno) && (
        <div id="ms-lec" style={css("background:var(--purple-l);border:1px solid rgba(123,111,212,.3);border-radius:var(--r);padding:14px;margin-bottom:8px")}>
          <div style={css("font-size:0.75rem;color:var(--purple-t);margin-bottom:6px")}>💜 una idea para vos</div>
          <div style={css("font-size:1rem;font-weight:500;color:var(--purple-t);margin-bottom:6px;line-height:1.4")}>Con tan poco sueño el cuerpo no se recupera.</div>
          <div style={css("font-size:0.9375rem;color:var(--muted);margin-bottom:12px;line-height:1.5")}>¿Querés algo cortito para leer antes de dormir?</div>
          <Opts value={s.lectura} options={[["si", "✅ sí, quiero algo"], ["no", "ahora no"]]} onPick={(v) => void set({ lectura: v as "si" | "no" })} />
          {s.lectura === "si" && (
            <a href="/cuidado/para-vos" id="ms-lec-ok" style={css("display:block;margin-top:10px;background:var(--purple);border-radius:var(--rs);padding:10px;text-decoration:none")}>
              <div style={css("font-size:0.6875rem;color:rgba(255,255,255,.85);margin-bottom:3px")}>para esta noche 🌙</div>
              <div style={css("font-size:0.9375rem;font-weight:500;color:#fff")}>&quot;Cómo apagar la cabeza antes de dormir&quot;</div>
            </a>
          )}
        </div>
      )}
      {show2 && (
        <Card id="ms2">
          <div style={css("font-size:0.75rem;color:var(--muted);margin-bottom:8px")}>Tu salud 🩺</div>
          <div style={css(qTitle)}>¿Tenés alguna enfermedad propia?</div>
          <div className="opts" style={css("margin-bottom:12px")}>
            {["presión alta", "diabetes", "colesterol", "ninguna"].map((e) => (
              <button type="button" key={e} aria-pressed={(s.enfermedades ?? []).includes(e)} className={`opt${(s.enfermedades ?? []).includes(e) ? " sel" : ""}`} onClick={() => void set({ enfermedades: e === "ninguna" ? ["ninguna"] : toggle((s.enfermedades ?? []).filter((x) => x !== "ninguna"), e) })}>
                {e}
              </button>
            ))}
          </div>
          <div style={css(qTitle)} id="ms2-q">
            ¿Cuándo fue tu última consulta médica?
          </div>
          <Opts value={s.consulta} labelId="ms2-q" options={[["este mes", "este mes"], ["3 meses", "3 meses"], ["6 meses", "6 meses"], ["+1 año", "+1 año"]]} onPick={(v) => void set({ consulta: v })} />
        </Card>
      )}
      {show3 && (
        <Card id="ms3">
          <div style={css("font-size:0.75rem;color:var(--muted);margin-bottom:8px")}>Un dato rápido 💊</div>
          <div style={css(qTitle)} id="ms3-q">
            ¿Cuándo te tomaste la presión por última vez?
          </div>
          <Opts value={s.presion} labelId="ms3-q" options={[["esta semana", "esta semana"], ["este mes", "este mes"], ["no recuerdo", "no recuerdo"], ["sin tensiómetro", "no tengo tensiómetro"]]} onPick={(v) => void set({ presion: v })} />
        </Card>
      )}
      {show4 && (
        <Card id="ms4">
          <div style={css("font-size:0.75rem;color:var(--muted);margin-bottom:8px")}>Tus momentos 🌸</div>
          <div style={css(qTitle)}>¿Tenés un hobby?</div>
          <div className="opts" style={css("margin-bottom:12px")}>
            {["🎨 manualidades", "📚 leer", "🌿 plantas", "🚶 caminar", "🎶 música", "🍳 cocinar", "ninguno"].map((h) => (
              <button type="button" key={h} aria-pressed={(s.hobbies ?? []).includes(h)} className={`opt${(s.hobbies ?? []).includes(h) ? " sel" : ""}`} onClick={() => void set({ hobbies: toggle(s.hobbies, h) })}>
                {h}
              </button>
            ))}
          </div>
          <div style={css(qTitle)} id="ms4-q">
            ¿Hace cuánto no lo hacés?
          </div>
          <Opts value={s.hobbyFrecuencia} labelId="ms4-q" options={[["esta semana", "esta semana"], ["hace semanas", "hace semanas"], ["hace meses", "hace meses"], ["ni lo recordaba", "ni lo recordaba"]]} onPick={(v) => void set({ hobbyFrecuencia: v })} />
        </Card>
      )}
      {show5 && (
        <Card id="ms5">
          <div style={css("font-size:0.75rem;color:var(--muted);margin-bottom:8px")}>Cerca tuyo 📍</div>
          <div style={css(qTitle)}>¿Queremos buscarte actividades cerca?</div>
          <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:10px")}>grupos, talleres, caminatas del barrio</div>
          <Opts value={s.actividades} options={[["si", "✅ sí, buscame algo"], ["no", "ahora no"]]} onPick={(v) => void set({ actividades: v as "si" | "no" })} />
        </Card>
      )}
      {done && s.actividades === "si" && (
        <div id="ms-acts" style={css("margin-top:4px")}>
          <div className="slabel">actividades cerca tuyo 📍</div>
          <div style={css("font-size:0.6875rem;color:var(--muted2);margin:-4px 0 8px")}>ejemplos de actividades · confirmá día y lugar antes de ir</div>
          <div className="cc c-blue" style={css("background:rgba(100,120,220,.06)")}>
            <div className="cc-top">
              <span className="pill-ok">caminata · gratis</span>
              <span style={css("font-size:0.75rem;color:var(--muted)")}>sáb 9hs</span>
            </div>
            <div className="cc-title">Caminata en grupo · Parque Rivadavia</div>
            <div className="cc-sub">Informal · vecinos · sin inscripción</div>
          </div>
          <div className="cc">
            <div className="cc-top">
              <span className="pill-m">taller · $0</span>
              <span style={css("font-size:0.75rem;color:var(--muted)")}>mié 17hs</span>
            </div>
            <div className="cc-title">Taller de tejido y conversación</div>
            <div className="cc-sub">Centro cultural · para mayores de 40</div>
          </div>
        </div>
      )}
      {done && (
        <div id="ms-res">
          <div className="insight">
            <div className="ins-l">✓ Perfil de salud propio guardado</div>
            <div className="ins-t" id="ms-res-t">
              Gracias por contarnos. Vamos a recordarte cuidarte a vos también.
            </div>
          </div>
          {["no recuerdo", "sin tensiómetro"].includes(s.presion ?? "") && (
            <div id="ms-ap" style={css("margin-top:8px")}>
              <div className="abar a-rose">
                <div>
                  <div className="at" style={css("color:var(--rose-t)")}>
                    ⏰ Recordatorio
                  </div>
                  <div className="as">Hace tiempo que no te tomás la presión. ¿Podés hacerlo esta semana?</div>
                </div>
              </div>
            </div>
          )}
          {["6 meses", "+1 año"].includes(s.consulta ?? "") && (
            <div id="ms-am" style={css("margin-top:8px")}>
              <div className="abar a-blue">
                <div>
                  <div className="at" style={css("color:var(--blue-t)")}>
                    🩺 Tu turno también importa
                  </div>
                  <div className="as">Hace mucho que no vas al médico. Guardá abajo los datos de tu médico de cabecera para pedir un turno.</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      <MedicoCabecera profile={profile} />
    </div>
  )
}

function MedicoCabecera({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const m = profile.data?.medicoCabecera ?? null
  const [edit, setEdit] = useState(false)
  const [later, setLater] = useState(false)
  const [v, setV] = useState({ nombre: "", especialidad: "", telefono: "", mail: "" })
  const tel = (m?.telefono ?? "").replace(/\D/g, "")
  if (later && !m) return null
  return (
    <div className="gap">
      <div className="slabel">tu médico de cabecera 🩺</div>
      {m && !edit ? (
        <div id="med-c">
          <div className="card" style={css("margin-bottom:8px")}>
            <div style={css("display:flex;align-items:center;gap:10px;margin-bottom:12px")}>
              <div style={css("width:42px;height:42px;border-radius:50%;background:var(--blue-l);display:flex;align-items:center;justify-content:center;font-size:1.375rem")} aria-hidden="true">
                👩‍⚕️
              </div>
              <div style={css("flex:1")}>
                <div style={css("font-size:1rem;font-weight:500")} id="mc-n">
                  {m.nombre || "—"}
                </div>
                <div style={css("font-size:0.8125rem;color:var(--muted)")} id="mc-e">
                  {m.especialidad || "Médico/a"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setV({ nombre: m.nombre, especialidad: m.especialidad, telefono: m.telefono, mail: m.mail })
                  setEdit(true)
                }}
                style={css("background:rgba(20,15,35,.07);border:1px solid rgba(20,15,35,.12);color:var(--muted);border-radius:var(--rs);padding:5px 10px;font-family:inherit;font-size:0.75rem;cursor:pointer")}
              >
                editar
              </button>
            </div>
            {tel && (
              <a href={`tel:${tel}`} className="prof-a" style={css("background:rgba(60,160,100,.08)")}>
                <span style={css("font-size:1.3125rem")}>📞</span>
                <div>
                  <div style={css("font-size:0.9375rem;font-weight:500;color:var(--green-t)")}>Llamar ahora</div>
                  <div style={css("font-size:0.75rem;color:var(--muted)")}>{m.telefono}</div>
                </div>
              </a>
            )}
            {m.mail && (
              <a href={`mailto:${m.mail}`} className="prof-a" style={css("background:rgba(100,120,220,.08)")}>
                <span style={css("font-size:1.3125rem")}>✉️</span>
                <div>
                  <div style={css("font-size:0.9375rem;font-weight:500;color:var(--blue-t)")}>Escribir por mail</div>
                  <div style={css("font-size:0.75rem;color:var(--muted)")}>{m.mail}</div>
                </div>
              </a>
            )}
            {tel && (
              <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" className="prof-a" style={css("background:rgba(60,180,60,.06)")}>
                <span style={css("font-size:1.3125rem")}>💬</span>
                <div>
                  <div style={css("font-size:0.9375rem;font-weight:500;color:var(--green-t)")}>WhatsApp</div>
                  <div style={css("font-size:0.75rem;color:var(--muted)")}>mensaje directo</div>
                </div>
              </a>
            )}
          </div>
        </div>
      ) : (
        <div id="med-f" className="card">
          <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:10px")}>Guardá sus datos. Un toque y podés llamar, escribir o WhatsApp.</div>
          <div className="field">
            <input className="inp" aria-label="Nombre del médico/a" placeholder="Nombre del médico/a" maxLength={200} value={v.nombre} onChange={(e) => setV((x) => ({ ...x, nombre: e.target.value }))} />
          </div>
          <div className="field">
            <input className="inp" aria-label="Especialidad" placeholder="Especialidad" maxLength={120} value={v.especialidad} onChange={(e) => setV((x) => ({ ...x, especialidad: e.target.value }))} />
          </div>
          <div className="field">
            <input className="inp" aria-label="Teléfono" type="tel" placeholder="Teléfono" maxLength={60} value={v.telefono} onChange={(e) => setV((x) => ({ ...x, telefono: e.target.value }))} />
          </div>
          <div className="field">
            <input className="inp" aria-label="Email" type="email" placeholder="Email (opcional)" maxLength={320} value={v.mail} onChange={(e) => setV((x) => ({ ...x, mail: e.target.value }))} />
          </div>
          <div className="g2">
            <button
              type="button"
              className="btn b-grad"
              style={css("font-size:0.9375rem")}
              onClick={() => {
                if (!v.nombre.trim() || !v.telefono.trim()) return toast("Completá nombre y teléfono.", "error")
                profile
                  .save({ medicoCabecera: v })
                  .then(() => {
                    setEdit(false)
                    toast("Médico de cabecera guardado")
                  })
                  .catch((e) => toast((e as Error).message, "error"))
              }}
            >
              Guardar
            </button>
            <button type="button" className="btn b-out" style={css("font-size:0.9375rem")} onClick={() => (edit ? setEdit(false) : setLater(true))}>
              Después
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Ingresos({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const [cap, setCap] = useState(false)
  const val = profile.data?.ingresos ?? null
  return (
    <div className="gap">
      <div style={css("background:rgba(83,74,183,.08);border:1px solid rgba(83,74,183,.3);border-radius:12px;padding:16px")}>
        {/* #a89be8 sobre lavanda queda < 3:1; mismo tono más oscuro. */}
        <div style={css("font-size:1rem;font-weight:500;color:#6B5BC4;margin-bottom:6px")} id="ingresos-q">
          ¿Tenés ingresos propios?
        </div>
        <div style={css("font-size:0.9375rem;color:var(--muted);margin-bottom:12px")}>Entendemos que el cuidado muchas veces afecta el trabajo. Queremos acompañarte mejor.</div>
        <div id="ingresos-opts">
          <Opts
            value={val}
            labelId="ingresos-q"
            options={[
              ["si", "sí, trabajo"],
              ["parcial", "parcialmente"],
              ["no", "no por ahora"],
            ]}
            onPick={(v) => {
              setCap(true)
              void profile.save({ ingresos: v as "si" | "parcial" | "no" }).catch((e) => toast((e as Error).message, "error"))
            }}
          />
        </div>
        {(cap || val) && (
          <div id="ingresos-cap" style={css("margin-top:10px;background:rgba(99,153,34,.08);border:1px solid rgba(99,153,34,.2);border-radius:8px;padding:12px")}>
            <div style={css("font-size:0.9375rem;font-weight:500;color:#4F7A16;margin-bottom:4px")}>¿Te gustaría que busquemos una capacitación sobre cuidado?</div>
            <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:8px")}>Hay programas de formación para cuidadores que se pueden hacer a distancia.</div>
            <button type="button" className="btn b-out" onClick={() => toast("Te vamos a avisar cuando tengamos opciones de capacitación", "info")} style={css("font-size:0.9375rem")}>
              Me interesa saber más
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const TEST = [
  ["ilusion", "¿Sentís que perdiste la ilusión por encarar proyectos nuevos por el cuidado?"],
  ["futuro", "¿Te preocupa la carga familiar que estás llevando y cómo va a ser tu futuro?"],
  ["psico", "¿Necesitaste ayuda psicológica y no encontraste el tiempo para buscarla?"],
  ["laboral", "¿El cuidado afectó tu vida profesional o laboral?"],
] as const
function TestCuidar({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const saved = profile.data?.test ?? {}
  const [r, setR] = useState<Record<string, "si" | "a veces" | "no">>({})
  const [plan, setPlan] = useState(false)
  const answers = { ...saved, ...r }
  const yes = (k: string) => answers[k] === "si" || answers[k] === "a veces"
  // tcGenerarPlan (9851): devoluciones fijas según las respuestas, no un diagnóstico.
  const items: { ico: string; texto: string; cta?: [string, string] }[] = []
  if (yes("ilusion")) items.push({ ico: "🌱", texto: "Perder las ganas de encarar cosas nuevas es común cuando el cuidado ocupa todo el lugar. No es falta de voluntad — es cansancio acumulado." })
  if (yes("futuro")) items.push({ ico: "🧭", texto: "Pensar en la carga familiar y el futuro pesa. Puede ayudar hablarlo con tu red de apoyo, en vez de sostenerlo sola.", cta: ["Ver mi red de apoyo →", "/cuidado/red"] })
  if (yes("psico")) items.push({ ico: "💬", texto: 'Necesitar ayuda psicológica y no encontrar el tiempo es más frecuente de lo que parece. No hace falta resolverlo hoy, pero vale la pena anotarlo como pendiente real, no como "algún día".' })
  if (yes("laboral")) items.push({ ico: "💼", texto: "Que el cuidado afecte lo profesional también es parte de la carga, aunque no se vea. No estás exagerando." })
  const repetidas = TEST.filter(([k]) => r[k] && (saved[k] === "si" || saved[k] === "a veces") && (r[k] === "si" || r[k] === "a veces")).length
  return (
    <div className="gap">
      <div style={css("background:rgba(196,83,126,.08);border:1px solid rgba(196,83,126,.25);border-radius:12px;padding:16px")}>
        <div style={css("font-size:1rem;font-weight:500;color:var(--rose-t);margin-bottom:6px")}>Cómo te afecta cuidar 💭</div>
        <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:14px")}>No hay respuestas correctas — esto es solo para vos, y para armarte algo más útil que un curso genérico.</div>
        <div id="test-cuidador-preguntas">
          {TEST.map(([k, q]) => (
            <div className="card c-dark" style={css("margin-bottom:8px")} key={k}>
              <div style={css("font-size:0.875rem;margin-bottom:8px")} id={`tc-${k}`}>
                {q}
              </div>
              <Opts
                value={answers[k]}
                labelId={`tc-${k}`}
                options={[
                  ["si", "sí"],
                  ["a veces", "a veces"],
                  ["no", "no"],
                ]}
                onPick={(v) => setR((x) => ({ ...x, [k]: v as "si" | "a veces" | "no" }))}
              />
            </div>
          ))}
        </div>
        {!plan && (
          <button
            type="button"
            className="btn b-grad"
            id="test-cuidador-btn"
            style={css("margin-top:6px;font-size:0.9375rem")}
            onClick={() => {
              setPlan(true)
              void profile.save({ test: answers }).catch((e) => toast((e as Error).message, "error"))
            }}
          >
            Ver qué te recomendamos
          </button>
        )}
        {plan && (
          <div id="test-cuidador-plan" style={css("margin-top:12px")}>
            {items.length === 0 ? (
              <div className="card c-dark" style={css("font-size:0.875rem;color:var(--muted)")}>
                Por ahora no notamos señales fuertes en estas preguntas. Igual, si algo cambia, podés volver a completarlo cuando quieras.
              </div>
            ) : (
              <>
                {items.map((it) => (
                  <div className="card c-dark" style={css("margin-bottom:8px")} key={it.ico}>
                    <div style={css("font-size:0.875rem;line-height:1.5")}>
                      {it.ico} {it.texto}
                    </div>
                    {it.cta && (
                      <a className="btn b-out" href={it.cta[1]} style={css("margin-top:8px;padding:8px;font-size:0.8125rem;display:block;text-align:center;text-decoration:none")}>
                        {it.cta[0]}
                      </a>
                    )}
                  </div>
                ))}
                {Object.values(answers).filter((v) => v === "si").length >= 2 && (
                  <div className="card c-dark" style={css("border-color:rgba(196,83,126,.35)")}>
                    <div style={css("font-size:0.875rem;color:var(--rose-t)")}>Se juntaron varias señales importantes. Si podés, considerá hablar con un profesional (psicólogo/a o médico/a de cabecera) — no como último recurso, sino como parte de cuidarte a vos también.</div>
                  </div>
                )}
                {repetidas >= 2 && (
                  <div className="card c-dark" style={css("border-color:rgba(196,83,126,.5);margin-top:8px")}>
                    <div style={css("font-size:0.875rem;color:var(--rose-t)")}>⚠️ Esto viene apareciendo hace tiempo, no es de hoy. Te sugerimos que lo comentes con tu médico/a de cabecera en tu próximo turno.</div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
