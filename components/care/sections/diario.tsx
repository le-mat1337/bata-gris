"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronRight, CircleHelp, ClipboardList, Copy, List, Lock, Plus, Send, Share2, Smile, Sparkles } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { wellbeingContextSchema, type WellbeingCommand, type WellbeingContext, type WellbeingEntry } from "@/lib/care/wellbeing"
import { shiftDay } from "@/lib/care/follow-up"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { CareAssistanceProvider, CareAssistanceSettings } from "../assistance-provider"
import { WellbeingPanel } from "../wellbeing-panel"
import { stopCareAudio } from "../care-audio"
import { useToast } from "../proto/shell"
import type { CareNews } from "@/lib/care/news"
import { useNews, whenText } from "../proto/news"
import { useCircleItems } from "../proto/items"
import { useInstructions } from "../proto/use-instructions"
import { usePersonalProfile } from "../proto/profile"
import { firstName } from "../proto/people"
import { Card, CardTitle, Choices, Empty, ErrorBox, Note, PageHead, ScreenBody, btnSm } from "./ui"
import { circleBase } from "./hub"
import { esPersonal } from "@/lib/care/personal"
import { CATEGORIES, ObsTag, ObservationDetail, ObservationForm, category, nivelOf, obsWhen, type Category } from "./observations"

// Diario (mockup 19): una lista de observaciones por semana con filtros por tipo, el detalle en su pantalla,
// «Para tener a mano o compartir» y las notas privadas de la cuenta (CU-09), que solo ve quien las escribe.

const today = () => new Date().toLocaleDateString("en-CA")
const fecha = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T12:00:00").toLocaleDateString("es-AR", opts)
/** «17 al 23 de octubre» o «28 de septiembre al 4 de octubre». */
const range = (from: string, to: string) => (from.slice(0, 7) === to.slice(0, 7) ? `${fecha(from, { day: "numeric" })} al ${fecha(to, { day: "numeric", month: "long" })}` : `${fecha(from, { day: "numeric", month: "long" })} al ${fecha(to, { day: "numeric", month: "long" })}`)

/* Textos para tener a mano (dArmarMiResumen y enviarResumenFamiliar del prototipo): no se envían a nadie. */
const LABEL = { symptom: "🌡️ Síntoma", behavior: "👀 Conducta", difficulty: "😮‍💨 Dificultad", positive: "✨ Positivo", question: "❓ Pregunta", general: "📝 Nota" } as const
function summaries(patient: CarePatientSummary, observations: CareNews[], profileName: string | null, now: number) {
  const fecha = new Date().toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })
  const preguntas = observations.filter((n) => n.current.content.category === "question" && n.current.content.questionState !== "resolved")
  const resto = observations.filter((n) => n.current.content.category !== "question").slice(0, 14)
  const week = observations.filter((n) => now - Date.parse(n.creator.at) < 7 * 86400000)
  const mio = [
    `Mi resumen antes de la consulta de ${patient.name}`,
    fecha,
    "─────────────────",
    preguntas.length ? `\n❓ PARA PREGUNTARLE AL MÉDICO:\n${preguntas.map((o) => `• ${o.current.content.text} (${whenText(o)})`).join("\n")}` : '\nNo marcaste ninguna nota como "pregunta" todavía. Cuando anotes algo en el diario, marcala como pregunta para que aparezca acá.',
    resto.length ? `\n📋 CÓMO ESTUVO ESTOS DÍAS (tus notas):\n${resto.map((o) => `${LABEL[o.current.content.category]}: ${o.current.content.text} (${whenText(o)})`).join("\n")}` : "",
    "\n─────────────────\nEsto es solo para vos, para tenerlo a mano en la consulta.",
  ].join("\n")
  const familia = [
    `*Resumen semanal de ${patient.name}*`,
    `Preparado por ${profileName?.split(" ")[0] ?? "quien cuida"} · ${fecha}`,
    "",
    week.length ? `*Observaciones de la semana*\n${week.map((o) => `${LABEL[o.current.content.category]}: ${o.current.content.text} (${whenText(o)})`).join("\n")}` : "Sin observaciones esta semana.",
  ].join("\n")
  return { mio, familia, fecha }
}

function CopyDialog({ open, title, sub, text, share, onClose, returnFocus }: { open: boolean; title: string; sub: string; text: string; share?: boolean; onClose: () => void; returnFocus: () => HTMLElement | null }) {
  const toast = useToast()
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="cuidado-dialog"
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          returnFocus()?.focus()
        }}
      >
        <DialogTitle className="cuidado-title text-[1.375rem]">{title}</DialogTitle>
        <DialogDescription className="text-care-muted">{sub}</DialogDescription>
        <pre tabIndex={0} aria-label="Texto del resumen" className="care-literal max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-care-bg2 p-4 font-[inherit] text-[0.9375rem]">
          {text}
        </pre>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="cuidado-btn w-full"
            onClick={() =>
              navigator.clipboard
                ?.writeText(text)
                .then(() => toast("Copiado"))
                .catch(() => toast("No pudimos copiar. Seleccioná el texto y copialo.", "error"))
            }
          >
            <Copy className="h-5 w-5" aria-hidden="true" />
            Copiar para tenerlo a mano
          </button>
          {share && typeof navigator !== "undefined" && "share" in navigator && (
            <button type="button" className="cuidado-btn-outline w-full" onClick={() => navigator.share({ title, text }).catch(() => {})}>
              <Share2 className="h-5 w-5" aria-hidden="true" />
              Compartir
            </button>
          )}
          <button type="button" className="cuidado-btn-outline w-full" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* Notas privadas de la cuenta con su estado (guardado en tu perfil privado) y la lectura sugerida del prototipo. */
const MOODS = [
  ["😮‍💨", "Agotamiento"],
  ["😔", "Triste"],
  ["😐", "Neutral"],
  ["🙂", "Bien"],
  ["😊", "Muy bien"],
] as const
const RECS = [
  { words: ["agotada", "agotado", "no puedo más", "no doy más", "estoy al límite", "cansada", "cansado"], t: "«Cómo sostener los momentos buenos»", tipo: "reflexión", min: "3 min" },
  { words: ["sola", "aislada", "cancelé", "cancele", "no salgo", "me olvido de mí"], t: "«Decir no sin culpa»", tipo: "lectura", min: "3 min" },
  { words: ["quién soy", "ser yo", "identidad", "me perdí", "desaparecer", "ya no soy", "antes era"], t: "«Cuidar sin desaparecer»", tipo: "reflexión", min: "6 min" },
  { words: ["culpa", "culpable", "no hago suficiente", "me siento mal", "tendría que"], t: "«La culpa del cuidador»", tipo: "lectura", min: "5 min" },
  { words: ["lloré", "triste", "tristeza", "angustia", "angustiada"], t: "«Está bien no estar bien»", tipo: "historia real", min: "4 min" },
  { words: ["gracias", "vale la pena", "feliz", "contenta", "me alegró", "sonrió"], t: "«Cómo sostener los momentos buenos»", tipo: "reflexión", min: "3 min" },
]
const OFFLINE_NOTES = "No pudimos comprobar tu espacio privado. Reintentá con conexión."
const recFor = (text: string) => RECS.find((r) => r.words.some((w) => text.toLowerCase().includes(w)))

export function PrivateNotesBlock({ enabled }: { enabled: boolean }) {
  const toast = useToast()
  const profile = usePersonalProfile(enabled)
  const [context, setContext] = useState<WellbeingContext | null>(null)
  const [error, setError] = useState("")
  const [verified, setVerified] = useState(false)
  const [mood, setMood] = useState<string | null>(null)
  // Como en Bienestar (CU-09): el espacio personal se vuelve a comprobar cada 15 s y al volver a la pantalla.
  // Mientras no se puede comprobar, las notas quedan ocultas e inertes y el borrador sigue en memoria; si la
  // cuenta ya no tiene espacio o la sesión venció, se descartan. Un cambio de día llega al borrador.
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/care/wellbeing?view=context", { cache: "no-store", signal: AbortSignal.timeout(8000) })
      if (!r.ok) {
        if ([401, 403, 404].includes(r.status)) setContext(null)
        throw Error(r.status === 401 ? "La sesión venció. Volvé a ingresar." : r.status === 404 ? "Tu espacio privado no está habilitado para esta cuenta." : OFFLINE_NOTES)
      }
      setContext(wellbeingContextSchema.parse(await r.json()))
      setVerified(true)
      setError("")
    } catch (e) {
      stopCareAudio()
      setVerified(false)
      setError(e instanceof Error && e.name === "Error" ? e.message : OFFLINE_NOTES)
    }
  }, [])
  useEffect(() => {
    if (!enabled) return
    const again = () => {
      if (!document.hidden) void load()
    }
    void Promise.resolve().then(load)
    const timer = setInterval(again, 15000)
    for (const e of ["focus", "online", "pageshow"]) window.addEventListener(e, again)
    document.addEventListener("visibilitychange", again)
    return () => {
      clearInterval(timer)
      for (const e of ["focus", "online", "pageshow"]) window.removeEventListener(e, again)
      document.removeEventListener("visibilitychange", again)
    }
  }, [enabled, load])
  const saved = (command: WellbeingCommand) => {
    if (command.action !== "note_create" || !mood || !("id" in command)) return
    const id = command.id
    const value = MOODS.find(([v]) => v === mood)?.[0]
    if (!value) return
    profile.save({ moods: { ...(profile.data?.moods ?? {}), [id]: value } }).catch(() => toast("La nota se guardó, pero no su estado. Reintentá.", "error"))
    setMood(null)
  }
  const aside = (e: WellbeingEntry) => {
    const m = profile.data?.moods?.[e.id]
    const label = MOODS.find(([v]) => v === m)?.[1]
    const rec = "text" in e.content ? recFor(e.content.text) : undefined
    return (
      <>
        {label && (
          <p className="flex items-center gap-2 text-[0.9375rem] text-care-muted">
            <Smile className="h-4 w-4" aria-hidden="true" />
            {label}
          </p>
        )}
        {rec && (
          <div className="rounded-2xl bg-care-rose-soft p-3">
            <p className="flex items-center gap-2 text-[0.875rem] font-medium text-care-rose-ink">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Basado en lo que escribiste
            </p>
            <p className="text-[0.9375rem]">
              {rec.t} · {rec.tipo} · {rec.min}
            </p>
            <Link href="/cuidado/para-vos" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
              Leer en Para vos
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        )}
      </>
    )
  }
  const failure = error && (
    <Card label="notas-err">
      <CardTitle id="notas-err" icon={Lock}>
        Tus notas privadas
      </CardTitle>
      <ErrorBox onRetry={() => void load()}>{error}</ErrorBox>
    </Card>
  )
  if (!context) return failure || <div className="cuidado-skel h-40" aria-hidden="true" />
  return (
    <>
      {failure}
      <div hidden={!verified} inert={!verified} style={{ display: verified ? "contents" : undefined }}>
        <WellbeingPanel
          key={context.profile.userId}
          mode="notas"
          context={context}
          enabled={enabled && verified}
          onDenied={() => {
            setVerified(false)
            setError("Tu acceso cambió. Volvé a abrir el Diario.")
          }}
          onContext={setContext}
          onSaved={saved}
          noteAside={aside}
          noteExtra={(locked) => <Choices legend="¿Cómo te sentís? (opcional)" name="nota-animo" options={MOODS} value={mood} disabled={locked} onChange={setMood} />}
        />
      </div>
    </>
  )
}

function DiarioCircle({ patient, enabled, onDenied, profileName, startNew }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; profileName: string | null; startNew: boolean }) {
  const router = useRouter()
  const params = useSearchParams()
  const news = useNews(patient, enabled, onDenied)
  const instructions = useInstructions(patient, enabled, onDenied)
  const niveles = useCircleItems(patient, "sintoma_nivel", enabled)
  const [form, setForm] = useState(startNew)
  const [filter, setFilter] = useState<Category | "all">("all")
  const [weeks, setWeeks] = useState(2)
  const [modal, setModal] = useState<"mio" | "familia" | null>(null)
  const [now] = useState(() => Date.now())
  const opener = useRef<HTMLElement | null>(null)
  const base = circleBase(patient)
  const diario = `${base}/diario`
  const ver = params.get("ver")
  const own = patient.role === "patient"
  const observations = useMemo(() => (news.items ?? []).filter((n) => !n.current.withdrawn), [news.items])
  const shown = filter === "all" ? observations : observations.filter((n) => n.current.content.category === filter)
  const t = today()
  // Semanas de siete días hasta hoy, por fecha de carga (como la lista anterior de «esta semana»).
  const groups = Array.from({ length: weeks }, (_, k) => {
    const to = shiftDay(t, -7 * k),
      from = shiftDay(t, -7 * k - 6)
    return { from, to, items: shown.filter((n) => n.creator.at.slice(0, 10) >= from && n.creator.at.slice(0, 10) <= to) }
  })
  const oldest = shiftDay(t, -7 * weeks + 1)
  const more = shown.some((n) => n.creator.at.slice(0, 10) < oldest)
  const pending = observations.filter((n) => n.current.content.category === "question" && n.current.content.questionState !== "resolved")
  const counts = CATEGORIES.map((c) => [c.key, observations.filter((n) => n.current.content.category === c.key).length] as const).filter(([, n]) => n > 0)
  const texts = summaries(patient, observations, profileName, now)
  const back = { href: diario, label: "Diario" }
  const detail = ver ? (news.items ?? []).find((n) => n.id === ver) : null
  if (ver)
    return (
      <ScreenBody>
        <PageHead title="Observación" sub={`Diario de ${patient.name}`} back={back} />
        {news.error && <ErrorBox onRetry={() => void news.reload()}>{news.error}</ErrorBox>}
        {!news.items && !news.error && <div className="cuidado-skel h-40" aria-hidden="true" />}
        {news.items && !detail && <Empty>Esta observación ya no está disponible o fue retirada.</Empty>}
        {detail && <ObservationDetail n={detail} news={news} instructions={instructions.records} niveles={niveles} onBack={() => router.push(diario)} />}
      </ScreenBody>
    )
  if (form)
    return (
      <ScreenBody>
        <PageHead title="Nueva observación" sub={`Diario de ${patient.name}`} back={back} />
        <ObservationForm news={news} instructions={instructions.records} niveles={niveles} onDone={() => setForm(false)} onCancel={() => setForm(false)} />
      </ScreenBody>
    )
  const obsItem = (n: CareNews) => (
    <li key={n.id} className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <ObsTag n={n} nivel={nivelOf(niveles, n.id)} />
      </div>
      <p className="care-literal mt-2">{n.current.content.text}</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2">
        <p className="text-[0.9375rem] text-care-muted">
          {obsWhen(n, t)} · {firstName(n.creator.name)}
        </p>
        <Link href={`${diario}?ver=${n.id}`} className="cuidado-btn-ghost text-[0.9375rem]">
          Ver detalle
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
    </li>
  )
  const left = (
    <>
      {counts.length > 0 && (
        <Choices
          legend="Mostrar"
          name="diario-filtro"
          options={[["all", `Todas (${observations.length})`] as const, ...counts.map(([k, n]) => [k, `${category(k).plural} (${n})`] as const)]}
          icons={{ all: List, ...Object.fromEntries(CATEGORIES.map((c) => [c.key, c.icon])) }}
          value={filter}
          allowNone={false}
          onChange={(v) => setFilter((v as Category | "all") ?? "all")}
        />
      )}
      {news.error && <ErrorBox onRetry={() => void news.reload()}>{news.error}</ErrorBox>}
      {!news.items && !news.error && <div className="cuidado-skel h-40" aria-hidden="true" />}
      {news.items && observations.length === 0 && <Empty>Todavía no hay observaciones. Usá «Nueva observación» para anotar un síntoma, una conducta, algo positivo, una pregunta o una nota para el médico.</Empty>}
      {news.items &&
        observations.length > 0 &&
        groups.map((g, k) => (
          <Card key={g.from} label={`semana-${k}`}>
            <CardTitle id={`semana-${k}`} extra={g.items.length ? <span className="cuidado-tag bg-care-bg2 text-care-ink">{g.items.length === 1 ? "1 observación" : `${g.items.length} observaciones`}</span> : undefined}>
              {k === 0 ? `Esta semana · ${range(g.from, g.to)}` : `Semana del ${range(g.from, g.to)}`}
            </CardTitle>
            {g.items.length ? <ul className="mt-1 divide-y divide-care-line">{g.items.map(obsItem)}</ul> : <p className="mt-2 text-care-muted">Sin observaciones en esta semana.</p>}
            {k === groups.length - 1 && more && (
              <button type="button" className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]" onClick={() => setWeeks((w) => w + 4)}>
                Ver semanas anteriores
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </Card>
        ))}
    </>
  )
  const right = (
    <>
      <Card label="preguntas">
        <CardTitle id="preguntas" icon={CircleHelp} extra={pending.length ? <span className="cuidado-tag bg-care-purple-soft text-care-purple-ink">{pending.length === 1 ? "1 pendiente" : `${pending.length} pendientes`}</span> : undefined}>
          Para la próxima consulta
        </CardTitle>
        {pending.length ? (
          <ul className="mt-2 divide-y divide-care-line">
            {pending.slice(0, 5).map((n) => (
              <li key={n.id} className="py-2">
                <Link href={`${diario}?ver=${n.id}`} className="cuidado-nav-item care-literal block min-h-11 py-1 hover:underline">
                  {n.current.content.text}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-care-muted">No hay preguntas pendientes. Anotá una con el tipo «Pregunta».</p>
        )}
        <p className="mt-1 text-[0.9375rem] text-care-muted">Marcala como resuelta cuando la hayas consultado. No es una respuesta médica.</p>
        {!esPersonal(patient) && (
          <Link href={`${diario}/resumen`} className={`cuidado-btn ${btnSm} mt-3`}>
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            Preparar resumen para el médico
          </Link>
        )}
      </Card>
      <Card label="compartir">
        <CardTitle id="compartir" icon={Send}>
          Para tener a mano o compartir
        </CardTitle>
        <ul className="mt-2 divide-y divide-care-line">
          <li className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Mi resumen para la consulta</span>
              <span className="block text-[0.9375rem] text-care-muted">Solo para vos: preguntas pendientes y cómo estuvo estos días. No se envía.</span>
            </span>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={(e) => { opener.current = e.currentTarget; setModal("mio") }} aria-label="Ver y copiar mi resumen para la consulta">
              <Copy className="h-5 w-5" aria-hidden="true" />
              Ver y copiar
            </button>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Resumen semanal para un familiar</span>
              <span className="block text-[0.9375rem] text-care-muted">Texto para pegar en un chat desde tu teléfono.</span>
            </span>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={(e) => { opener.current = e.currentTarget; setModal("familia") }} aria-label="Ver y copiar el resumen semanal para un familiar">
              <Copy className="h-5 w-5" aria-hidden="true" />
              Ver y copiar
            </button>
          </li>
        </ul>
      </Card>
      <PrivateNotesBlock enabled={enabled} />
    </>
  )
  return (
    <ScreenBody wide>
      <PageHead
        title="Diario"
        sub={own ? "Tus observaciones y notas" : `Observaciones de ${patient.name}`}
        actions={
          <>
            <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              Nueva observación
            </button>
            {!esPersonal(patient) && (
              <Link href={`${diario}/resumen`} className="cuidado-btn-outline">
                <ClipboardList className="h-5 w-5" aria-hidden="true" />
                Resumen para el médico
              </Link>
            )}
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">{left}</div>
        <div className="min-w-0 space-y-5">{right}</div>
      </div>
      <Note>Las observaciones se comparten con {own ? "quienes te cuidan" : `quienes cuidan a ${firstName(patient.name)}`}. No le avisan al médico: para eso está el resumen para el médico.</Note>
      <CareAssistanceSettings />
      <CopyDialog open={modal === "mio"} title="Mi resumen para la consulta" sub={`${patient.name} · ${texts.fecha} · solo para vos`} text={texts.mio} onClose={() => setModal(null)} returnFocus={() => opener.current} />
      <CopyDialog open={modal === "familia"} title="Resumen semanal" sub={`${patient.name} · para compartir con un familiar`} text={texts.familia} share onClose={() => setModal(null)} returnFocus={() => opener.current} />
    </ScreenBody>
  )
}

/** Diario: el de una persona (observaciones y notas privadas) o, sin persona, solo tus notas privadas. */
export function DiarioScreen({ patient, enabled, onDenied, profileName, startNew }: { patient: CarePatientSummary | null; enabled: boolean; onDenied: () => void; profileName: string | null; startNew: boolean }) {
  if (!patient)
    return (
      <ScreenBody>
        <PageHead title="Diario" sub="Tus notas privadas · solo vos las ves" />
        <PrivateNotesBlock enabled={enabled} />
      </ScreenBody>
    )
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <DiarioCircle patient={patient} enabled={enabled} onDenied={onDenied} profileName={profileName} startNew={startNew} />
    </CareAssistanceProvider>
  )
}
