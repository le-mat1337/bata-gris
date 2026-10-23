/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { useState } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { CareSummariesPanel } from "../summaries-panel"
import { CareAssistanceProvider } from "../assistance-provider"
import { css } from "./css"
import { Screen, Topbar, useToast } from "./shell"
import { NIVEL_PILL, NewsCard, NewsDetail, NewsForm, useNews, whenText, type Nivel } from "./news"
import { useCircleItems } from "./items"
import type { CareInstruction } from "@/lib/care/instructions"
import { useInstructions } from "./use-instructions"
import { usePrivateNotes } from "./own-wellbeing"
import { usePersonalProfile } from "./profile"

// nKW (cuidador.html 3658): lectura sugerida según palabras de la nota. Contenido genérico.
const RECS = [
  { words: ["agotada", "agotado", "no puedo más", "no doy más", "estoy al límite", "cansada", "cansado"], t: "\"Cómo sostener los momentos buenos\"", tipo: "reflexión", min: "3 min", cls: "nr-rose", tc: "var(--rose-t)", btn: "var(--rose)" },
  { words: ["sola", "aislada", "cancelé", "cancele", "no salgo", "me olvido de mí"], t: "\"Decir no sin culpa\"", tipo: "lectura", min: "3 min", cls: "nr-blue", tc: "var(--blue-t)", btn: "var(--blue)" },
  { words: ["quién soy", "ser yo", "identidad", "me perdí", "desaparecer", "ya no soy", "antes era"], t: "\"Cuidar sin desaparecer\"", tipo: "reflexión", min: "6 min", cls: "nr-amber", tc: "#9A6B12", btn: "#B8832A" },
  { words: ["culpa", "culpable", "no hago suficiente", "me siento mal", "tendría que"], t: "\"La culpa del cuidador\"", tipo: "lectura", min: "5 min", cls: "nr-green", tc: "var(--green-t)", btn: "#3CA064" },
  { words: ["lloré", "triste", "tristeza", "angustia", "angustiada"], t: "\"Está bien no estar bien\"", tipo: "historia real", min: "4 min", cls: "nr-rose", tc: "var(--rose-t)", btn: "var(--rose)" },
  { words: ["gracias", "vale la pena", "feliz", "contenta", "me alegró", "sonrió"], t: "\"Cómo sostener los momentos buenos\"", tipo: "reflexión", min: "3 min", cls: "nr-amber", tc: "#9A6B12", btn: "#B8832A" },
]
const recFor = (text: string) => RECS.find((r) => r.words.some((w) => text.toLowerCase().includes(w)))

function Copyable({ title, sub, text, onClose, share }: { title: string; sub: string; text: string; onClose: () => void; share?: boolean }) {
  const toast = useToast()
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="care-dialog" style={css("background:#FFFFFF;border:1px solid rgba(20,15,35,.12);border-radius:14px;padding:22px;max-width:360px")}>
        <DialogTitle style={css("font-size:1.125rem;font-weight:500;margin-bottom:4px")}>{title}</DialogTitle>
        <div style={css("font-size:0.8125rem;color:rgba(20,15,35,.48);margin-bottom:12px")}>{sub}</div>
        <div style={css("background:rgba(20,15,35,.04);border-radius:8px;padding:10px;font-size:0.8125rem;color:rgba(20,15,35,.7);line-height:1.7;margin-bottom:14px;max-height:280px;overflow-y:auto;white-space:pre-wrap")}>{text}</div>
        <div style={css("display:flex;flex-direction:column;gap:8px;margin-bottom:12px")}>
          <button
            type="button"
            onClick={() =>
              navigator.clipboard
                ?.writeText(text)
                .then(() => toast("Copiado"))
                .catch(() => toast("No pudimos copiar. Seleccioná el texto y copialo.", "error"))
            }
            style={css("background:rgba(196,83,126,.18);border:1px solid rgba(196,83,126,.4);border-radius:8px;padding:12px;font-size:1rem;color:#9D315A;cursor:pointer;font-family:inherit")}
          >
            📋 Copiar para tenerlo a mano
          </button>
          {share && typeof navigator !== "undefined" && "share" in navigator && (
            <button type="button" onClick={() => navigator.share({ title, text }).catch(() => {})} style={css("background:rgba(83,74,183,.1);border:1px solid rgba(83,74,183,.3);border-radius:8px;padding:12px;font-size:1rem;color:#534AB7;cursor:pointer;font-family:inherit")}>
              📤 Compartir
            </button>
          )}
        </div>
        <button type="button" onClick={onClose} style={css("width:100%;background:none;border:1px solid rgba(20,15,35,.1);border-radius:8px;padding:10px;font-size:0.9375rem;color:rgba(20,15,35,.48);cursor:pointer;font-family:inherit")}>
          Cerrar
        </button>
      </DialogContent>
    </Dialog>
  )
}

export function Diario({
  patient,
  enabled,
  onDenied,
  profileName,
  startNew,
}: {
  patient: CarePatientSummary | null
  enabled: boolean
  onDenied: () => void
  profileName: string | null
  startNew: boolean
}) {
  return (
    <Screen id="diario">
      <Topbar title="Diario" sub={patient && patient.role !== "patient" ? `Observaciones de ${patient.name}` : "Tus observaciones y notas"} />
      {patient ? (
        <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied}>
          <DiarioCircle patient={patient} enabled={enabled} onDenied={onDenied} startNew={startNew} profileName={profileName} />
        </CareAssistanceProvider>
      ) : (
        <div className="scroll">
          <PrivateNotes enabled={enabled} />
        </div>
      )}
    </Screen>
  )
}

/* «Síntomas de hoy» con su nivel, traído del inicio (rework L7). El Diario se rediseña en L8. */
function SintomasHoy({ patient, enabled, onDenied, records }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; records: CareInstruction[] | null }) {
  const symptoms = useNews(patient, enabled, onDenied, "category=symptom")
  const niveles = useCircleItems(patient, "sintoma_nivel", enabled)
  const [form, setForm] = useState(false)
  const nivelDe = (newsId: string) => niveles.items?.find((i) => i.data.newsId === newsId)?.data.nivel as Nivel | undefined
  const today = new Date().toLocaleDateString("en-CA")
  const todaySymptoms = (symptoms.items ?? []).filter((n) => !n.current.withdrawn && (n.current.content.date ?? n.creator.at.slice(0, 10)) === today)
  return (
    <section aria-labelledby="sintomas-hoy" className="gap" id="sintomas">
      <h2 id="sintomas-hoy" className="slabel slabel-familiar">
        síntomas de hoy 🌡️
      </h2>
      <div id="sintomas-lista">
        {todaySymptoms.map((n) => (
          <div key={n.id} className="card c-dark" style={css("margin-bottom:8px")}>
            <div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:8px")}>
              <span style={css("font-size:0.8125rem;color:var(--muted)")}>{n.current.content.precision === "day" ? whenText(n) : `${whenText(n).replace(" ", " · ")}hs`}</span>
              {nivelDe(n.id) && <span className={NIVEL_PILL[nivelDe(n.id)!]}>{nivelDe(n.id)}</span>}
            </div>
            <div className="care-literal" style={css("font-size:0.9375rem;color:rgba(20,15,35,.75);line-height:1.5;margin:0")}>
              {n.current.content.text}
            </div>
            <NewsDetail n={n} news={symptoms} instructions={records} />
          </div>
        ))}
      </div>
      {form ? (
        <div style={css("margin-bottom:8px")}>
          <NewsForm news={symptoms} instructions={records} fixed="symptom" white={false} title="Registrar síntomas de hoy" placeholder="¿Cómo estuvo hoy? Dolor, cansancio, ánimo, apetito..." levels={(newsId, nivel) => niveles.write(null, { newsId, nivel })} onDone={() => setForm(false)} />
        </div>
      ) : (
        <button type="button" className="btn b-out" disabled={!enabled} onClick={() => setForm(true)} style={css("font-size:0.9375rem;margin-bottom:4px")}>
          ➕ registrar síntomas
        </button>
      )}
    </section>
  )
}

function DiarioCircle({ patient, enabled, onDenied, startNew, profileName }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; startNew: boolean; profileName: string | null }) {
  const news = useNews(patient, enabled, onDenied)
  const instructions = useInstructions(patient, enabled, onDenied)
  const [form, setForm] = useState(startNew)
  const [npForm, setNpForm] = useState(false)
  const [modal, setModal] = useState<"mio" | "familia" | null>(null)
  const [send, setSend] = useState(false)
  const [now] = useState(() => Date.now())
  const all = (news.items ?? []).filter((n) => !n.current.withdrawn)
  const observations = all.filter((n) => n.current.content.category !== "general")
  const week = observations.filter((n) => now - Date.parse(n.creator.at) < 7 * 86400000)
  const general = all.filter((n) => n.current.content.category === "general")
  const fecha = new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })
  const preguntas = observations.filter((n) => n.current.content.category === "question" && n.current.content.questionState !== "resolved")
  const resto = observations.filter((n) => n.current.content.category !== "question").slice(0, 14)
  const label = { symptom: "🌡️ Síntoma", behavior: "👀 Conducta", difficulty: "😮‍💨 Dificultad", positive: "✨ Positivo", question: "❓ Pregunta", general: "📝 Nota" } as const
  // dArmarMiResumen (6371): solo para tenerlo a mano; no se envía a nadie.
  const mio = [
    `Mi resumen antes de la consulta de ${patient.name}`,
    fecha,
    "─────────────────",
    preguntas.length ? `\n❓ PARA PREGUNTARLE AL MÉDICO:\n${preguntas.map((o) => `• ${o.current.content.text} (${whenText(o)})`).join("\n")}` : '\nNo marcaste ninguna nota como "pregunta" todavía. Cuando anotes algo en el diario, marcala como pregunta para que aparezca acá.',
    resto.length ? `\n📋 CÓMO ESTUVO ESTOS DÍAS (tus notas):\n${resto.map((o) => `${label[o.current.content.category]}: ${o.current.content.text} (${whenText(o)})`).join("\n")}` : "",
    "\n─────────────────\nEsto es solo para vos, para tenerlo a mano en la consulta.",
  ].join("\n")
  // enviarResumenFamiliar (6412): texto para compartir desde el teléfono, sin envío desde el servidor.
  const familia = [
    `*Resumen semanal de ${patient.name}*`,
    `Preparado por ${profileName?.split(" ")[0] ?? "quien cuida"} · ${fecha}`,
    "",
    week.length ? `*Observaciones de la semana*\n${week.map((o) => `${label[o.current.content.category]}: ${o.current.content.text} (${whenText(o)})`).join("\n")}` : "Sin observaciones esta semana.",
  ].join("\n")
  return (
    <>
      <div style={css("padding:0 18px 12px")}>
        <button type="button" className="btn b-grad" disabled={!enabled} style={css("font-size:0.9375rem;font-weight:600;box-shadow:0 2px 12px rgba(196,83,126,.45)")} onClick={() => setForm(true)}>
          + Agregar nueva observación
        </button>
      </div>
      <div className="scroll">
        {form && (
          <div id="d-form" style={css("margin-bottom:13px")}>
            <NewsForm news={news} instructions={instructions.records} onDone={() => setForm(false)} />
          </div>
        )}
        <SintomasHoy patient={patient} enabled={enabled} onDenied={onDenied} records={instructions.records} />
        <div className="slabel">
          esta semana · <span id="d-cnt">{week.length}</span> observaciones
        </div>
        <div id="d-lista">
          {news.error && (
            <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
              <div className="as">{news.error}</div>
            </div>
          )}
          {news.items && week.length === 0 && (
            <div className="card" style={css("margin-bottom:8px;font-size:0.8125rem;color:var(--muted)")}>
              Todavía no cargaste observaciones. Usá &quot;+ Agregar nueva observación&quot; arriba.
            </div>
          )}
          {week.map((n, i) => (
            <NewsCard key={n.id} n={n} last={i === week.length - 1} news={news} instructions={instructions.records} />
          ))}
        </div>
        <div className="g2" style={css("margin-bottom:8px")}>
          <button type="button" className="btn b-grad" disabled={!enabled} onClick={() => setSend((v) => !v)}>
            📤 Enviar al médico
          </button>
          <button type="button" className="btn b-out" onClick={() => setModal("mio")}>
            📝 Mi resumen para preguntarle
          </button>
        </div>
        <button type="button" className="btn b-out" onClick={() => setModal("familia")} style={css("width:100%;margin-bottom:16px;font-size:0.875rem")}>
          👨‍👩‍👧 Enviar resumen semanal a un familiar
        </button>
        {send && (
          <div className="proto-legacy" style={css("margin-bottom:16px")}>
            <CareSummariesPanel patient={patient} enabled={enabled} onDenied={onDenied} />
          </div>
        )}
        <div className="slabel slabel-familiar">📋 notas del familiar · para el médico</div>
        <div style={css("background:var(--bg3);border-radius:var(--r);overflow:hidden;border:1px solid rgba(20,15,35,.06);margin-bottom:16px")}>
          <div style={css("background:#F5F2FA;padding:13px 15px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(20,15,35,.05)")}>
            <div>
              <div style={css("font-size:0.9375rem;font-weight:500")}>Notas del familiar</div>
              <div style={css("font-size:0.6875rem;color:var(--muted2)")}>se pueden enviar al médico antes de la consulta</div>
            </div>
            <button type="button" disabled={!enabled} onClick={() => setNpForm(true)} style={css("background:rgba(20,15,35,.08);border:1px solid rgba(20,15,35,.12);color:var(--muted);border-radius:var(--rs);padding:5px 11px;font-family:'DM Sans',sans-serif;font-size:0.8125rem;cursor:pointer")}>
              + nota
            </button>
          </div>
          {npForm && (
            <div id="np-form" style={css("padding:12px;border-bottom:1px solid rgba(20,15,35,.05)")}>
              <NewsForm news={news} instructions={instructions.records} fixed="general" title="Nueva nota del familiar" placeholder="Observaciones sobre el familiar · síntomas · cambios · preguntas para el médico..." onDone={() => setNpForm(false)} />
            </div>
          )}
          <div id="np-lista" style={css("padding:4px 0")}>
            {general.length === 0 ? (
              <div style={css("padding:14px;font-size:0.9375rem;color:var(--muted2)")} id="np-empty">
                Sin notas del familiar todavía
              </div>
            ) : (
              general.map((n) => (
                <div key={n.id} style={css("padding:12px 14px;border-bottom:1px solid rgba(20,15,35,.04)")}>
                  <div style={css("font-size:0.6875rem;color:var(--muted2);margin-bottom:4px")}>
                    {whenText(n)} · {n.creator.name}
                  </div>
                  <div className="care-literal" style={css("font-size:0.9375rem;line-height:1.55;color:rgba(20,15,35,.65);margin:0")}>
                    {n.current.content.text}
                  </div>
                  <NewsDetail n={n} news={news} instructions={instructions.records} />
                </div>
              ))
            )}
          </div>
        </div>
        <PrivateNotes enabled={enabled} />
      </div>
      {modal === "mio" && <Copyable title="📝 Mi resumen para la consulta" sub={`${patient.name} · ${fecha} · solo para vos`} text={mio} onClose={() => setModal(null)} />}
      {modal === "familia" && <Copyable title="👨‍👩‍👧 Resumen semanal" sub={`${patient.name} · para compartir con un familiar`} text={familia} share onClose={() => setModal(null)} />}
    </>
  )
}

/* «✍️ notas libres · solo para vos» (2020–2053) con las notas privadas de la cuenta (CU-09). */
const MOODS = ["😮‍💨", "😔", "😐", "🙂", "😊"] as const
type Mood = (typeof MOODS)[number]
function PrivateNotes({ enabled }: { enabled: boolean }) {
  const notes = usePrivateNotes(enabled)
  const profile = usePersonalProfile(enabled)
  const [mood, setMood] = useState<Mood | null>(null)
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function save() {
    setBusy(true)
    try {
      const id = await notes.create(text.trim())
      // nMood (2031): el estado elegido se guarda en tu perfil privado, junto a la nota.
      if (mood) await profile.save({ moods: { ...(profile.data?.moods ?? {}), [id]: mood } }).catch(() => toast("La nota se guardó, pero no su estado. Reintentá.", "error"))
      toast("Nota guardada · solo vos la ves")
      setText("")
      setMood(null)
      setReview(false)
      setOpen(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="slabel" id="notas">
        ✍️ notas libres · solo para vos
      </div>
      <div style={css("background:var(--bg3);border-radius:var(--r);overflow:hidden;border:1px solid rgba(20,15,35,.06);margin-bottom:10px")}>
        <div style={css("background:#F5F2FA;padding:13px 15px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(20,15,35,.05)")}>
          <div>
            <div style={css("font-size:0.9375rem;font-weight:500")}>Tu espacio libre</div>
            <div style={css("font-size:0.6875rem;color:var(--muted2)")}>nadie más lo ve · sin reglas</div>
          </div>
          <button type="button" disabled={!enabled} onClick={() => setOpen(true)} style={css("background:rgba(20,15,35,.08);border:1px solid rgba(20,15,35,.12);color:var(--muted);border-radius:var(--rs);padding:5px 11px;font-family:'DM Sans',sans-serif;font-size:0.8125rem;cursor:pointer")}>
            + nota
          </button>
        </div>
        {open && (
          <div id="n-form" style={css("padding:12px;border-bottom:1px solid rgba(20,15,35,.05)")}>
            <textarea
              id="n-txt"
              aria-label="Tu nota privada"
              placeholder="Escribí lo que necesitás soltar..."
              value={text}
              maxLength={4000}
              disabled={review || busy}
              onChange={(e) => setText(e.target.value)}
              style={css(
                "width:100%;height:90px;padding:10px;border-radius:var(--rs);border:1px solid rgba(20,15,35,.1);font-family:'DM Sans',sans-serif;font-size:0.9375rem;resize:none;background:#F5F2FA;color:var(--text);outline:none;line-height:1.6;margin-bottom:10px",
              )}
            />
            <div style={css("display:flex;align-items:center;gap:8px;margin-bottom:10px")}>
              <span style={css("font-size:0.8125rem;color:var(--muted)")} id="n-moods-label">
                estado:
              </span>
              <div id="n-moods" style={css("display:flex;gap:8px")} role="radiogroup" aria-labelledby="n-moods-label">
                {MOODS.map((m) => (
                  <button type="button" key={m} role="radio" aria-checked={mood === m} disabled={review || busy} onClick={() => setMood(mood === m ? null : m)} style={{ ...css("font-size:1.5rem;cursor:pointer;transition:opacity .15s;background:none;border:none;padding:0"), opacity: mood === m ? 1 : 0.35 }}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {error && (
              <div className="abar a-rose" role="alert" style={css("margin-bottom:8px")}>
                <div className="as">{error}</div>
              </div>
            )}
            {review && (
              <div className="abar a-green" style={css("margin-bottom:8px")}>
                <div className="as">Se guarda solo en tu cuenta. No la ve tu familia ni el médico.</div>
              </div>
            )}
            <div className="g2">
              <button
                type="button"
                className="btn b-grad"
                disabled={busy}
                style={css("font-size:0.9375rem")}
                onClick={() => {
                  if (!text.trim()) return setError("Escribí tu nota.")
                  setError("")
                  if (review) void save()
                  else setReview(true)
                }}
              >
                {review ? (busy ? "Guardando…" : "Confirmar") : "Guardar nota"}
              </button>
              <button type="button" className="btn b-out" disabled={busy} style={css("font-size:0.9375rem")} onClick={() => (review ? setReview(false) : setOpen(false))}>
                {review ? "Corregir" : "Cancelar"}
              </button>
            </div>
          </div>
        )}
        <div id="n-lista" style={css("padding:4px 0")}>
          {notes.error && <div style={css("padding:12px 14px;font-size:0.875rem;color:var(--rose-t)")}>{notes.error}</div>}
          {notes.items && notes.items.length === 0 && <div style={css("padding:14px;font-size:0.9375rem;color:var(--muted2)")}>Todavía no escribiste notas.</div>}
          {notes.items?.map((n, i) => {
            const t = "text" in n.content ? n.content.text : ""
            const rec = recFor(t)
            return (
              <div key={n.id} style={css(i < (notes.items?.length ?? 0) - 1 ? "padding:12px 14px;border-bottom:1px solid rgba(20,15,35,.04)" : "padding:12px 14px")}>
                <div style={css("display:flex;justify-content:space-between;margin-bottom:5px")}>
                  <span style={css("font-size:1.1875rem")} aria-hidden="true">
                    {profile.data?.moods?.[n.id] ?? "📝"}
                  </span>
                  <span style={css("font-size:0.6875rem;color:var(--muted2)")}>{new Date(n.createdAt).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: n.zone })}</span>
                </div>
                <div className="care-literal" style={css("font-size:0.9375rem;line-height:1.55;color:rgba(20,15,35,.65);margin:0 0 8px")}>
                  {t}
                </div>
                {rec && (
                  <div className={`nota-rec ${rec.cls}`}>
                    <div style={{ ...css("font-size:0.6875rem;font-weight:500;margin-bottom:3px"), color: rec.tc }}>✨ basado en lo que escribiste</div>
                    <div style={css("font-size:0.8125rem;color:rgba(20,15,35,.7);margin-bottom:4px")}>{rec.t}</div>
                    <div style={css("display:flex;justify-content:space-between;align-items:center")}>
                      <span style={css("font-size:0.6875rem;color:var(--muted)")}>
                        {rec.tipo} · {rec.min}
                      </span>
                      <a href="/cuidado/para-vos" style={{ ...css("border-radius:4px;padding:2px 8px;font-size:0.6875rem;color:#fff;cursor:pointer;text-decoration:none"), background: rec.btn }}>
                        leer →
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="abar a-green">
        <div>
          <div className="at" style={css("color:var(--green-t)")}>
            💚 Solo tuyo
          </div>
          <div className="as">Tus notas no se comparten con nadie — ni el médico ni la familia las ven.</div>
        </div>
      </div>
    </>
  )
}
