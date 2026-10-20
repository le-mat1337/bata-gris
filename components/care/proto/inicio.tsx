/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { useEffect, useState, type ReactNode } from "react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { CareDeliveries } from "../deliveries-panel"
import { CareCoordination } from "../coordination-panel"
import { CareAssistanceProvider } from "../assistance-provider"
import { ReminderOpening } from "../reminder-opening"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { css, famColor, famTheme } from "./css"
import { firstName, type CarePerson } from "./people"
import { Acc, Bnav, FloatingPills, Screen, Topbar, useAccState, useViendoToast } from "./shell"
import { useInstructions } from "./use-instructions"
import { useFollow } from "./use-follow"
import { MedicationAcc, IndicationsAcc } from "./medication"
import { Habits } from "./habits"
import { NIVEL_PILL, NewsDetail, NewsForm, useNews, whenText, type Nivel } from "./news"
import { caregiverScore, useOwnWellbeing, wellbeingSummary, type OwnWellbeing } from "./own-wellbeing"
import { MedicosAcc, ProximoTurno, TramitesAcc, TurnosAcc, useCircleItems } from "./items"
import { useOwnTurnos, usePersonalProfile } from "./profile"

type People = { yo: CarePerson | null; familiares: CarePerson[] }
type Common = {
  people: People
  profileName: string | null
  work: string | null
  enabled: boolean
  logoutForm: string
}

/* ── Selector de personas (renderSelectorFamiliar 8133) ── */
function PersonSelector({ people, current, onNotice }: { people: People; current: string; onNotice: (title: string, text: string) => void }) {
  const [hint, setHint] = useState(false)
  useEffect(() => {
    try {
      // localStorage solo existe en el cliente; leerlo al montar evita un desajuste de hidratación.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHint(!localStorage.getItem("bg_hint_circulos_visto"))
    } catch {}
  }, [])
  const yoOn = current === "yo"
  const active = people.familiares.find((p) => p.circleId === current)
  const remember = (name: string) => {
    try {
      sessionStorage.setItem("bg-viendo", name)
    } catch {}
  }
  const wrap = "display:flex;flex-direction:column;align-items:center;cursor:pointer;flex-shrink:0;text-decoration:none"
  return (
    <div id="selector-familiar-wrap" style={css("padding:10px 16px 0")}>
      <nav aria-label="Elegir persona" style={css("display:flex;gap:14px;justify-content:safe center;overflow-x:auto;padding:6px 4px 4px")}>
        <a href="/cuidado" style={css(wrap)} aria-current={yoOn ? "page" : undefined} aria-label={people.yo ? `Yo: ${people.yo.name}` : "Yo"} onClick={() => remember("vos")}>
          <div
            style={css(
              `width:76px;height:76px;border-radius:50%;background:#EFEBF7;border:3px solid ${yoOn ? "var(--text)" : "rgba(20,15,35,.2)"};display:flex;align-items:center;justify-content:center;font-size:1.0625rem;font-weight:500;color:var(--text);transition:border-color .2s;box-shadow:${yoOn ? "0 0 0 3px rgba(20,15,35,.12)" : "none"}`,
            )}
          >
            Yo
          </div>
        </a>
        {people.familiares.map((p) => {
          const c = famColor(p.colorIndex ?? 0),
            sel = p.circleId === current
          return (
            <a key={p.circleId} href={`/cuidado/${p.circleId}`} style={css(wrap)} aria-current={sel ? "page" : undefined} aria-label={`${p.name}, ${p.hospitalName}`} onClick={() => remember(p.homonym ? `${p.name} (${p.hospitalName})` : p.name)}>
              <div
                style={css(
                  `width:76px;height:76px;border-radius:50%;background:${c.bg};border:3px solid ${sel ? c.bottom : "transparent"};display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.15;padding:4px;box-sizing:border-box;font-size:0.9375rem;font-weight:500;color:${c.bottom};transition:border-color .2s;box-shadow:${sel ? "0 0 0 3px " + c.bg : "none"};overflow:hidden`,
                )}
              >
                {p.name}
              </div>
              {/* Same name in two hospitals (OBS-20): the hospital tells them apart. */}
              {p.homonym && (
                <span style={css("font-size:0.6875rem;color:var(--muted);max-width:88px;text-align:center;margin-top:4px;line-height:1.2;overflow-wrap:anywhere")}>{p.hospitalName}</span>
              )}
            </a>
          )
        })}
        <a href="/cuidado/agregar" style={css(wrap)} aria-label="Agregar familiar">
          <div
            style={css(
              "width:76px;height:76px;border-radius:50%;border:3px dashed rgba(20,15,35,.25);display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.2;padding:4px;box-sizing:border-box;font-size:0.8125rem;font-weight:500;color:rgba(20,15,35,.48)",
            )}
          >
            + agregar
            <br />
            familiar
          </div>
        </a>
      </nav>
      {hint && (
        <div style={css("display:flex;align-items:center;gap:6px;justify-content:center;margin:4px 0 8px;font-size:0.75rem;color:var(--muted2)")}>
          <span>👆 tocá un círculo para ver esa persona</span>
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem("bg_hint_circulos_visto", "1")
              } catch {}
              setHint(false)
            }}
            style={css("cursor:pointer;text-decoration:underline;background:none;border:none;padding:0;color:inherit;font:inherit")}
          >
            entendido
          </button>
        </div>
      )}
      <div style={css("display:flex;justify-content:center;gap:14px;margin:8px 0 4px")}>
        {yoOn || !active ? (
          <a href="/cuidado/perfil" style={css("background:none;border:none;color:rgba(20,15,35,.48);font-size:0.75rem;cursor:pointer;font-family:inherit;padding:0;text-decoration:none")}>
            ✏️ editar mi perfil
          </a>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onNotice(`Editar a ${active.name}`, `Los datos de ${active.name} vienen de su ficha en ${active.hospitalName}. Si hay que corregir algo, pedíselo a administración del hospital.`)}
              style={css("background:none;border:none;color:rgba(20,15,35,.48);font-size:0.75rem;cursor:pointer;font-family:inherit;padding:0")}
            >
              ✏️ editar a {active.name}
            </button>
            <button
              type="button"
              onClick={() => onNotice(`Eliminar a ${active.name}`, `Tu acceso al cuidado de ${active.name} lo habilita administración. Si querés dejar de verlo, pedile a administración que revoque el vínculo.`)}
              style={css("background:none;border:none;color:#C2457F;font-size:0.75rem;cursor:pointer;font-family:inherit;padding:0")}
            >
              🗑️ eliminar
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/* ── Accesos rápidos (renderAccesosRapidos 8215) ── */
function QuickAccess({ esYo, gastos, diario }: { esYo: boolean; gastos: string; diario: string }) {
  const circ = (ico: string, label: string, href: string, bg: string, border: string) => (
    <a key={label} href={href} style={css("display:flex;flex-direction:column;align-items:center;cursor:pointer;flex-shrink:0;text-decoration:none")}>
      <div style={css(`width:58px;height:58px;border-radius:50%;background:${bg};border:2px solid ${border};display:flex;align-items:center;justify-content:center;font-size:1.5rem`)} aria-hidden="true">
        {ico}
      </div>
      <div style={css("font-size:0.6875rem;color:var(--muted);margin-top:4px;text-align:center;max-width:64px")}>{label}</div>
    </a>
  )
  return (
    <div id="accesos-rapidos-wrap" style={css("display:flex;gap:16px;justify-content:center;padding:14px 16px 4px;flex-wrap:wrap")}>
      {circ("💰", esYo ? "mis gastos" : "sus gastos", gastos, "rgba(60,160,100,.12)", "var(--green-t)")}
      {esYo ? circ("📋", "diario", diario, "var(--blue-l)", "var(--blue-t)") : circ("✍️", "anotación", diario, "var(--blue-l)", "var(--blue-t)")}
      {circ("🤍", "yo", "/cuidado/bienestar", "rgba(20,15,35,.06)", "rgba(20,15,35,.35)")}
      {circ("🤝", "red", "/cuidado/red", "var(--rose-l)", "var(--rose-t)")}
    </div>
  )
}

/* ── Score de cuidador (renderCuidadorScore 6261) ── */
function ScoreCard({ own, hasPatients, hasName }: { own: OwnWellbeing; hasPatients: boolean; hasName: boolean }) {
  const { score, nudge, href, color } = caregiverScore(own, hasPatients, hasName)
  const R = 19,
    C = 2 * Math.PI * R
  // El número usa el mismo tono a ≥3:1 cuando el color del anillo queda por debajo.
  const text = color === "#e0a94a" ? "#9A6B12" : color === "#3CA0A0" ? "#2C8080" : color
  return (
    <div id="cuidador-score-wrap" style={css("padding:4px 16px 0")}>
      <div className="slabel" style={css("margin-bottom:6px")}>
        👤 vos, como cuidador/a
      </div>
      <div className="card c-dark" style={css("padding:12px 14px;display:flex;align-items:center;gap:12px")}>
        <svg width="48" height="48" viewBox="0 0 48 48" style={css("flex-shrink:0;transform:rotate(-90deg)")} aria-hidden="true">
          <circle cx="24" cy="24" r={R} fill="none" stroke="rgba(20,15,35,.08)" strokeWidth="4" />
          <circle cx="24" cy="24" r={R} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - score / 100)} style={css("transition:stroke-dashoffset .5s ease")} />
        </svg>
        <div style={css("flex:1;min-width:0")}>
          <div style={css("display:flex;align-items:baseline;gap:5px;margin-bottom:2px")}>
            <span style={{ ...css("font-family:var(--fh);font-weight:800;font-size:1.0625rem"), color: text }}>{own ? score : "—"}</span>
            <span style={css("font-size:0.6875rem;color:var(--muted2)")}>/100 · tu score de cuidador</span>
          </div>
          {own &&
            (nudge ? (
              <a href={href} style={css("font-size:0.8125rem;color:var(--muted);cursor:pointer;text-decoration:none;display:block")}>
                💬 {nudge} <span style={css("text-decoration:underline;color:var(--text)")}>completar</span>
              </a>
            ) : (
              <div style={css("font-size:0.8125rem;color:var(--muted)")}>Todo al día ✨</div>
            ))}
        </div>
      </div>
    </div>
  )
}

/* ── Tu bienestar (bloque-bienestar-inicio 1957) ── */
function WellbeingBlock({ own }: { own: OwnWellbeing }) {
  const s = wellbeingSummary(own?.checkins ?? [])
  return (
    <div className="gap" id="bloque-bienestar-inicio">
      <div className="slabel">tu bienestar</div>
      <div className="card c-blue">
        <div style={css("display:flex;align-items:center;gap:14px")}>
          <div style={css("width:58px;height:58px;border-radius:50%;border:2px solid var(--blue-t);display:flex;align-items:center;justify-content:center;flex-direction:column;flex-shrink:0;box-shadow:0 0 12px rgba(100,120,220,.2)")}>
            <div id="bi-ini-score" style={css("font-size:1.5rem;font-weight:300;color:var(--text);line-height:1")}>
              {s.score}
            </div>
            <div style={css("font-size:0.625rem;color:var(--muted)")}>/100</div>
          </div>
          <div style={css("flex:1")}>
            <div id="bi-ini-titulo" style={css("font-size:1rem;font-weight:500;margin-bottom:4px")}>
              {s.title}
            </div>
            <div id="bi-ini-sub" style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:10px")}>
              {s.sub}
            </div>
            <a className="btn b-out" href="/cuidado/bienestar" style={css("padding:8px;font-size:0.8125rem;display:block;text-align:center;text-decoration:none")}>
              Ver mi espacio →
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}

function NewObservation({ href }: { href: string }) {
  return (
    <div className="gap">
      <a href={href} style={css("display:flex;align-items:center;gap:10px;padding:12px;background:rgba(196,83,126,.06);border-radius:var(--rs);cursor:pointer;border:1px dashed rgba(196,83,126,.3);text-decoration:none")}>
        <span style={css("font-size:1.5rem")} aria-hidden="true">
          ✏️
        </span>
        <div>
          <div style={css("font-size:0.9375rem;font-weight:500;color:var(--rose-t)")}>Nueva observación del familiar</div>
          <div style={css("font-size:0.75rem;color:#B23D68")}>antes de que se te olvide</div>
        </div>
      </a>
    </div>
  )
}

function DoctorSummary({ href }: { href: string }) {
  return (
    <div className="gap">
      <div style={css("display:flex;align-items:center;justify-content:space-between;margin-bottom:8px")}>
        <div className="slabel" style={css("margin:0")}>
          resumen para el médico
        </div>
        <a href={href} style={css("background:rgba(13,148,136,.12);border:1px solid rgba(13,148,136,.3);border-radius:8px;padding:5px 10px;font-size:0.75rem;color:#0F766E;cursor:pointer;font-family:inherit;text-decoration:none")}>
          📝 Preparar resumen para la consulta
        </a>
      </div>
    </div>
  )
}

function Notice({ notice, onClose }: { notice: { title: string; text: string } | null; onClose: () => void }) {
  return (
    <AlertDialog open={Boolean(notice)} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent className="care-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{notice?.title}</AlertDialogTitle>
          <AlertDialogDescription>{notice?.text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>Entendido</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Frame({
  people,
  current,
  title,
  sub,
  titleColor,
  theme,
  work,
  logoutForm,
  back,
  quick,
  own,
  hasName,
  proximo,
  children,
}: {
  people: People
  current: string
  title: string
  sub: ReactNode
  titleColor: string
  theme: ReturnType<typeof famTheme>
  work: string | null
  logoutForm: string
  back: boolean
  quick: ReactNode
  own: OwnWellbeing
  hasName: boolean
  proximo: ReactNode
  children: ReactNode
}) {
  const [notice, setNotice] = useState<{ title: string; text: string } | null>(null)
  useViendoToast()
  return (
    <Screen id="inicio" style={theme}>
      <FloatingPills back={back} work={work} logoutForm={logoutForm} />
      <Topbar title={title} sub={sub} titleId="ini-n" subId="ini-s" titleStyle={{ color: titleColor }} />
      {proximo}
      <PersonSelector people={people} current={current} onNotice={(t, x) => setNotice({ title: t, text: x })} />
      {quick}
      <ScoreCard own={own} hasPatients={people.familiares.length + (people.yo ? 1 : 0) > 0} hasName={hasName} />
      {children}
      <Bnav active="inicio" yo={people.yo} familiares={people.familiares} current={current} hrefFor={(c) => (c === "yo" ? "/cuidado" : `/cuidado/${c}`)} />
      <Notice notice={notice} onClose={() => setNotice(null)} />
    </Screen>
  )
}

/* ── Inicio con una persona del círculo (o «Yo» cuando la cuenta es la paciente) ── */
export function InicioCirculo({ patient, person, noticeId, onDenied, ...common }: Common & { patient: CarePatientSummary; person: CarePerson; noticeId?: string; onDenied: () => void }) {
  const { people, profileName, work, enabled, logoutForm } = common
  const esYo = patient.role === "patient"
  const [acc, toggle] = useAccState(patient.circleId)
  const instructions = useInstructions(patient, enabled, onDenied)
  const follow = useFollow(patient, enabled, onDenied)
  const symptoms = useNews(patient, enabled, onDenied, "category=symptom")
  const notes = useNews(patient, enabled, onDenied, "category=general")
  const own = useOwnWellbeing(enabled)
  const turnos = useCircleItems(patient, "turno", enabled)
  const medicos = useCircleItems(patient, "medico", enabled)
  const tramites = useCircleItems(patient, "tramite", enabled)
  const niveles = useCircleItems(patient, "sintoma_nivel", enabled)
  const nivelDe = (newsId: string) => niveles.items?.find((i) => i.data.newsId === newsId)?.data.nivel as Nivel | undefined
  const medicoNames = (medicos.items ?? []).map((m) => String(m.data.nombre ?? "")).filter(Boolean)
  const [form, setForm] = useState<"sintoma" | "anotacion" | null>(null)
  const theme = famTheme(esYo ? null : person.colorIndex)
  const accent = esYo ? "var(--text)" : famColor(person.colorIndex ?? 0).bottom
  const name = profileName ? firstName(profileName) : ""
  const others = people.familiares.map((p) => (p.homonym ? `${p.name} (${p.hospitalName})` : p.name))
  const title = esYo ? (name ? `Hola, ${name}` : "Hola, vos") : `Info de ${patient.name}`
  const sub = esYo ? (others.length ? `cuidando a ${others.join(" y ")}` : "tu espacio") : `perfil de cuidado${person.homonym ? ` · ${patient.hospitalName}` : ""}`
  const diario = esYo ? "/cuidado/diario" : `/cuidado/${patient.circleId}/diario`
  const today = new Date().toLocaleDateString("en-CA")
  const todaySymptoms = (symptoms.items ?? []).filter((n) => !n.current.withdrawn && (n.current.content.date ?? n.creator.at.slice(0, 10)) === today)
  const ownNotes = (notes.items ?? []).filter((n) => !n.current.withdrawn)
  return (
    <Frame
      people={people}
      current={esYo ? "yo" : patient.circleId}
      title={title}
      sub={sub}
      titleColor={accent}
      theme={theme}
      work={work}
      logoutForm={logoutForm}
      back={!esYo}
      own={own}
      hasName={Boolean(profileName)}
      quick={<QuickAccess esYo={esYo} gastos={`/cuidado/${patient.circleId}/gastos`} diario={diario} />}
      proximo={<ProximoTurno turnos={turnos.items} quien={people.familiares.length + (people.yo ? 1 : 0) > 1 ? (esYo ? "tuyo" : `de ${patient.name}`) : null} />}
    >
      <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
        <main className="scroll" id="care-content">
          <NewObservation href={`${diario}?nueva=1`} />
          <CareDeliveries patient={patient} enabled={enabled} onDenied={onDenied} onIncorporated={() => void instructions.reload()} onAddIndication={() => toggle("acc-indicaciones", true)} turnos={turnos.items} />
          <div id="cobertura-card" />
          <div id="checkin-paciente-card">{noticeId && <ReminderOpening id={noticeId} enabled={enabled} onDenied={onDenied} />}</div>
          <TurnosAcc state={turnos} medicos={medicoNames} yo={esYo} open={Boolean(acc["acc-turnos"])} onToggle={(v) => toggle("acc-turnos", v)} />
          <MedicosAcc state={medicos} open={Boolean(acc["acc-medicos"])} onToggle={(v) => toggle("acc-medicos", v)} />
          <MedicationAcc patient={patient} state={instructions} enabled={enabled} onDenied={onDenied} open={Boolean(acc["acc-medicacion"])} onToggle={(v) => toggle("acc-medicacion", v)} />
          <IndicationsAcc patient={patient} state={instructions} follow={follow} enabled={enabled} onDenied={onDenied} open={Boolean(acc["acc-indicaciones"])} onToggle={(v) => toggle("acc-indicaciones", v)} />
          <TramitesAcc state={tramites} open={Boolean(acc["acc-tramites"])} onToggle={(v) => toggle("acc-tramites", v)} />
          <Habits patient={patient} follow={follow} records={instructions.records} enabled={enabled} onDenied={onDenied} activo={people.familiares.length > 1 && !esYo ? patient.name : null} />
          <Acc id="acc-sintomas" label="síntomas de hoy 🌡️" open={Boolean(acc["acc-sintomas"])} onToggle={() => toggle("acc-sintomas")}>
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
                  <NewsDetail n={n} news={symptoms} instructions={instructions.records} />
                </div>
              ))}
            </div>
            {form === "sintoma" ? (
              <div style={css("margin-bottom:8px")}>
                <NewsForm news={symptoms} instructions={instructions.records} fixed="symptom" white={false} title="Registrar síntomas de hoy" placeholder="¿Cómo estuvo hoy? Dolor, cansancio, ánimo, apetito..." levels={(newsId, nivel) => niveles.write(null, { newsId, nivel })} onDone={() => setForm(null)} />
              </div>
            ) : (
              <button type="button" className="btn b-out" disabled={!enabled} onClick={() => setForm("sintoma")} style={css("font-size:0.9375rem;margin-bottom:4px")}>
                ➕ registrar síntomas
              </button>
            )}
          </Acc>
          <Acc id="acc-anotaciones" label={esYo ? "mis anotaciones ✍️" : `anotaciones de ${patient.name} ✍️`} familiar={false} labelId="anotaciones-label" open={Boolean(acc["acc-anotaciones"])} onToggle={() => toggle("acc-anotaciones")}>
            <div id="anotaciones-lista">
              {notes.items && ownNotes.length === 0 && (
                <div className="card c-dark" style={css("margin-bottom:8px;font-size:0.8125rem;color:var(--muted)")}>
                  Todavía no cargaste ninguna anotación{esYo ? " propia" : ` de ${patient.name}`}. Usá &quot;+ nueva anotación&quot; para sumar la primera.
                </div>
              )}
              {ownNotes.map((n) => (
                <div key={n.id} className="card c-dark" style={css("margin-bottom:8px")}>
                  <div style={css("font-size:0.75rem;color:var(--muted);margin-bottom:4px")}>
                    {whenText(n)} · {n.creator.name}
                  </div>
                  <div className="care-literal" style={css("font-size:0.9375rem;color:rgba(20,15,35,.75);line-height:1.5;margin:0")}>
                    {n.current.content.text}
                  </div>
                  <NewsDetail n={n} news={notes} instructions={instructions.records} />
                </div>
              ))}
            </div>
            {form === "anotacion" ? (
              <div style={css("margin-bottom:8px")}>
                <NewsForm news={notes} instructions={instructions.records} fixed="general" white={false} title="Nueva anotación" placeholder="Algo que querés recordar, preguntar al médico, o simplemente registrar..." onDone={() => setForm(null)} />
              </div>
            ) : (
              <button type="button" className="btn b-out" disabled={!enabled} onClick={() => setForm("anotacion")} style={css("font-size:0.9375rem;margin-bottom:4px")}>
                ➕ nueva anotación
              </button>
            )}
          </Acc>
          {esYo ? <WellbeingBlock own={own} /> : <div id="bloque-bienestar-inicio" hidden />}
          <DoctorSummary href={`${diario}#resumen`} />
          <Acc id="acc-integrantes" label="integrantes del círculo 👥" open={Boolean(acc["acc-integrantes"])} onToggle={() => toggle("acc-integrantes")}>
            <div className="proto-legacy">
              <CareCoordination patient={patient} enabled={enabled} onDenied={onDenied} />
            </div>
          </Acc>
        </main>
      </CareAssistanceProvider>
    </Frame>
  )
}

/* ── Inicio «Yo» sin círculo propio: tu espacio, accesos y bienestar ── */
export function InicioYo({ ...common }: Common) {
  const { people, profileName, work, enabled, logoutForm } = common
  const own = useOwnWellbeing(enabled)
  const profile = usePersonalProfile(enabled)
  const turnos = useOwnTurnos(profile)
  const [acc, toggle] = useAccState("yo")
  const name = profileName ? firstName(profileName) : ""
  const others = people.familiares.map((p) => (p.homonym ? `${p.name} (${p.hospitalName})` : p.name))
  return (
    <Frame
      people={people}
      current="yo"
      title={name ? `Hola, ${name}` : "Hola, vos"}
      sub={others.length > 1 ? `cuidando a ${others.join(" y ")}` : others.length === 1 ? `cuidando a ${others[0]}` : "bienvenida"}
      titleColor="var(--text)"
      theme={famTheme(null)}
      work={work}
      logoutForm={logoutForm}
      back={false}
      own={own}
      hasName={Boolean(profileName)}
      quick={<QuickAccess esYo gastos="/cuidado/gastos" diario="/cuidado/diario" />}
      proximo={<ProximoTurno turnos={turnos.items} quien={people.familiares.length ? "tuyo" : null} />}
    >
      <main className="scroll" id="care-content">
        <NewObservation href={people.familiares[0] ? `/cuidado/${people.familiares[0].circleId}/diario?nueva=1` : "/cuidado/diario"} />
        <div className="slabel" id="resumen-medico-label">
          última consulta
        </div>
        <div id="resumen-medico-card">
          <div className="card c-rose">
            <div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:10px")}>
              <span style={css("font-size:1rem;font-weight:500;color:var(--rose-t)")}>Resumen del médico</span>
            </div>
            <div style={css("font-size:0.8125rem;color:var(--muted);margin-bottom:10px")}>
              {people.familiares.length ? "Elegí a la persona que cuidás para ver lo que compartió su médico." : "Todavía no tenés personas habilitadas. Cuando administración te habilite, vas a ver acá lo que comparta su médico."}
            </div>
          </div>
        </div>
        <div id="cobertura-card" />
        <div id="checkin-paciente-card" />
        <TurnosAcc state={turnos} medicos={profile.data?.medicoCabecera?.nombre ? [profile.data.medicoCabecera.nombre] : []} yo open={Boolean(acc["acc-turnos"])} onToggle={(v) => toggle("acc-turnos", v)} />
        <WellbeingBlock own={own} />
        <DoctorSummary href={people.familiares[0] ? `/cuidado/${people.familiares[0].circleId}/diario#resumen` : "/cuidado/diario"} />
      </main>
    </Frame>
  )
}
