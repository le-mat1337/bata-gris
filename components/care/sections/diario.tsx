"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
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
import type { AppLocale } from "@/lib/i18n/config"
import { formatDateTime, monthNames } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"
import { CATEGORIES, ObsTag, ObservationDetail, ObservationForm, categoryPlural, nivelOf, obsWhen, type Category } from "./observations"

// Diario (mockup 19): una lista de observaciones por semana con filtros por tipo, el detalle en su pantalla,
// «Para tener a mano o compartir» y las notas privadas de la cuenta (CU-09), que solo ve quien las escribe.

const today = () => new Date().toLocaleDateString("en-CA")
type DiaryT = Translator<"careSummaries">
/** «17 al 23 de octubre» o «28 de septiembre al 4 de octubre» (en inglés, «October 17–23»). */
const range = (from: string, to: string, t: DiaryT, locale: AppLocale) => {
  const months = monthNames(locale)
  return t("diario.range", {
    sameMonth: from.slice(0, 7) === to.slice(0, 7) ? "yes" : "no",
    fromDay: Number(from.slice(8, 10)),
    fromMonth: months[Number(from.slice(5, 7)) - 1],
    toDay: Number(to.slice(8, 10)),
    toMonth: months[Number(to.slice(5, 7)) - 1],
  })
}

/* Textos para tener a mano (dArmarMiResumen y enviarResumenFamiliar del prototipo): no se envían a nadie. */
const EMOJI = { symptom: "🌡️", behavior: "👀", difficulty: "😮‍💨", positive: "✨", question: "❓", general: "📝" } as const
const SEPARATOR = "─────────────────"
function summaries(patient: CarePatientSummary, observations: CareNews[], profileName: string | null, now: number, t: DiaryT, locale: AppLocale) {
  const o = (key: Category) => `${EMOJI[key]} ${t(`observations.categories.${key}.label`)}`
  const when = (n: CareNews) => whenText(n, t, locale)
  const fecha = formatDateTime(locale, new Date(), { day: "numeric", month: "long", year: "numeric" })
  const preguntas = observations.filter((n) => n.current.content.category === "question" && n.current.content.questionState !== "resolved")
  const resto = observations.filter((n) => n.current.content.category !== "question").slice(0, 14)
  const week = observations.filter((n) => now - Date.parse(n.creator.at) < 7 * 86400000)
  const mio = [
    t("diario.copy.mineTitle", { name: patient.name }),
    fecha,
    SEPARATOR,
    preguntas.length ? `\n❓ ${t("diario.copy.questionsHeading")}\n${preguntas.map((n) => `• ${n.current.content.text} (${when(n)})`).join("\n")}` : `\n${t("diario.copy.noQuestions")}`,
    resto.length ? `\n📋 ${t("diario.copy.daysHeading")}\n${resto.map((n) => `${o(n.current.content.category)}: ${n.current.content.text} (${when(n)})`).join("\n")}` : "",
    `\n${SEPARATOR}\n${t("diario.copy.mineFooter")}`,
  ].join("\n")
  const familia = [
    t("diario.copy.familyTitle", { name: patient.name }),
    t("diario.copy.preparedBy", { name: profileName?.split(" ")[0] ?? t("diario.copy.someoneCaring"), date: fecha }),
    "",
    week.length ? `${t("diario.copy.weekHeading")}\n${week.map((n) => `${o(n.current.content.category)}: ${n.current.content.text} (${when(n)})`).join("\n")}` : t("diario.copy.noWeek"),
  ].join("\n")
  return { mio, familia, fecha }
}

function CopyDialog({ open, title, sub, text, share, onClose, returnFocus }: { open: boolean; title: string; sub: string; text: string; share?: boolean; onClose: () => void; returnFocus: () => HTMLElement | null }) {
  const t = useTranslations("careSummaries.diario.copyDialog")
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
        <pre tabIndex={0} aria-label={t("textLabel")} className="care-literal max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-care-bg2 p-4 font-[inherit] text-[0.9375rem]">
          {text}
        </pre>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="cuidado-btn w-full"
            onClick={() =>
              navigator.clipboard
                ?.writeText(text)
                .then(() => toast(t("copied")))
                .catch(() => toast(t("copyFailed"), "error"))
            }
          >
            <Copy className="h-5 w-5" aria-hidden="true" />
            {t("copy")}
          </button>
          {share && typeof navigator !== "undefined" && "share" in navigator && (
            <button type="button" className="cuidado-btn-outline w-full" onClick={() => navigator.share({ title, text }).catch(() => {})}>
              <Share2 className="h-5 w-5" aria-hidden="true" />
              {t("share")}
            </button>
          )}
          <button type="button" className="cuidado-btn-outline w-full" onClick={onClose}>
            {t("close")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* Notas privadas de la cuenta con su estado (guardado en tu perfil privado) y la lectura sugerida del prototipo. */
// El emoji es lo que se guarda en el perfil; el rótulo sale de messages (diario.moods.<clave>).
const MOODS = [
  ["😮‍💨", "exhausted"],
  ["😔", "sad"],
  ["😐", "neutral"],
  ["🙂", "good"],
  ["😊", "veryGood"],
] as const
// Palabras que se buscan en la nota para sugerir una lectura (no se muestran): una lista por idioma, la del
// idioma de la pantalla, así el español conserva exactamente sus coincidencias.
const RECS = [
  {
    words: {
      "es-AR": ["agotada", "agotado", "no puedo más", "no doy más", "estoy al límite", "cansada", "cansado"], // i18n-ignore: palabras clave para buscar en la nota, no se muestran
      "en-US": ["exhausted", "can't anymore", "can't take it", "at my limit", "burned out", "burnt out", "tired"],
    },
    title: "goodMoments", kind: "reflection", minutes: 3,
  },
  {
    words: {
      "es-AR": ["sola", "aislada", "cancelé", "cancele", "no salgo", "me olvido de mí"], // i18n-ignore: palabras clave para buscar en la nota, no se muestran
      "en-US": ["lonely", "isolated", "canceled", "cancelled", "don't go out", "forget about myself"],
    },
    title: "sayingNo", kind: "reading", minutes: 3,
  },
  {
    words: {
      "es-AR": ["quién soy", "ser yo", "identidad", "me perdí", "desaparecer", "ya no soy", "antes era"], // i18n-ignore: palabras clave para buscar en la nota, no se muestran
      "en-US": ["who i am", "being me", "identity", "lost myself", "disappear", "not myself anymore", "used to be"],
    },
    title: "notDisappearing", kind: "reflection", minutes: 6,
  },
  {
    words: {
      "es-AR": ["culpa", "culpable", "no hago suficiente", "me siento mal", "tendría que"], // i18n-ignore: palabras clave para buscar en la nota, no se muestran
      "en-US": ["guilt", "guilty", "not doing enough", "feel bad", "i should"],
    },
    title: "guilt", kind: "reading", minutes: 5,
  },
  {
    words: {
      "es-AR": ["lloré", "triste", "tristeza", "angustia", "angustiada"], // i18n-ignore: palabras clave para buscar en la nota, no se muestran
      "en-US": ["cried", "crying", "sad", "sadness", "anguish", "distressed"],
    },
    title: "notOkay", kind: "trueStory", minutes: 4,
  },
  {
    words: {
      "es-AR": ["gracias", "vale la pena", "feliz", "contenta", "me alegró", "sonrió"], // i18n-ignore: palabras clave para buscar en la nota, no se muestran
      "en-US": ["thank", "worth it", "happy", "glad", "smiled"],
    },
    title: "goodMoments", kind: "reflection", minutes: 3,
  },
] as const
const recFor = (text: string, locale: AppLocale) =>
  RECS.find((r) => (r.words[locale] as readonly string[]).some((w) => text.toLowerCase().includes(w)))

export function PrivateNotesBlock({ enabled }: { enabled: boolean }) {
  const t = useTranslations("careSummaries.diario"),
    locale = useLocale()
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
        throw Error(t(r.status === 401 ? "notes.sessionExpired" : r.status === 404 ? "notes.disabled" : "notes.offline"))
      }
      setContext(wellbeingContextSchema.parse(await r.json()))
      setVerified(true)
      setError("")
    } catch (e) {
      stopCareAudio()
      setVerified(false)
      setError(e instanceof Error && e.name === "Error" ? e.message : t("notes.offline"))
    }
  }, [t])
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
    profile.save({ moods: { ...(profile.data?.moods ?? {}), [id]: value } }).catch(() => toast(t("notes.moodNotSaved"), "error"))
    setMood(null)
  }
  const aside = (e: WellbeingEntry) => {
    const m = profile.data?.moods?.[e.id]
    const moodKey = MOODS.find(([v]) => v === m)?.[1]
    const label = moodKey ? t(`moods.${moodKey}`) : undefined
    const rec = "text" in e.content ? recFor(e.content.text, locale) : undefined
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
              {t("rec.basedOn")}
            </p>
            <p className="text-[0.9375rem]">
              {t(`rec.titles.${rec.title}`)} · {t(`rec.kinds.${rec.kind}`)} · {t("rec.minutes", { minutes: rec.minutes })}
            </p>
            <Link href="/cuidado/para-vos" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
              {t("rec.read")}
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        )}
      </>
    )
  }
  const failure = error && (
    <Card label="notas-err" /* i18n-ignore: id de aria-labelledby, no se muestra */>
      <CardTitle id="notas-err" icon={Lock}>
        {t("notes.title")}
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
            setError(t("notes.accessChanged"))
          }}
          onContext={setContext}
          onSaved={saved}
          noteAside={aside}
          noteExtra={(locked) => <Choices legend={t("notes.moodLegend")} name="nota-animo" options={MOODS.map(([v, k]) => [v, t(`moods.${k}`)] as const)} value={mood} disabled={locked} onChange={setMood} />}
        />
      </div>
    </>
  )
}

function DiarioCircle({ patient, enabled, onDenied, profileName, startNew }: { patient: CarePatientSummary; enabled: boolean; onDenied: () => void; profileName: string | null; startNew: boolean }) {
  const t = useTranslations("careSummaries"),
    tObs = useTranslations("careSummaries.observations"),
    locale = useLocale()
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
  const day = today()
  // Semanas de siete días hasta hoy, por fecha de carga (como la lista anterior de «esta semana»).
  const groups = Array.from({ length: weeks }, (_, k) => {
    const to = shiftDay(day, -7 * k),
      from = shiftDay(day, -7 * k - 6)
    return { from, to, items: shown.filter((n) => n.creator.at.slice(0, 10) >= from && n.creator.at.slice(0, 10) <= to) }
  })
  const oldest = shiftDay(day, -7 * weeks + 1)
  const more = shown.some((n) => n.creator.at.slice(0, 10) < oldest)
  const pending = observations.filter((n) => n.current.content.category === "question" && n.current.content.questionState !== "resolved")
  const counts = CATEGORIES.map((c) => [c.key, observations.filter((n) => n.current.content.category === c.key).length] as const).filter(([, n]) => n > 0)
  const texts = summaries(patient, observations, profileName, now, t, locale)
  const back = { href: diario, label: t("diario.title") }
  const detail = ver ? (news.items ?? []).find((n) => n.id === ver) : null
  if (ver)
    return (
      <ScreenBody>
        <PageHead title={t("diario.observation")} sub={t("diario.journalOf", { name: patient.name })} back={back} />
        {news.error && <ErrorBox onRetry={() => void news.reload()}>{news.error}</ErrorBox>}
        {!news.items && !news.error && <div className="cuidado-skel h-40" aria-hidden="true" />}
        {news.items && !detail && <Empty>{t("diario.unavailable")}</Empty>}
        {detail && <ObservationDetail n={detail} news={news} instructions={instructions.records} niveles={niveles} onBack={() => router.push(diario)} />}
      </ScreenBody>
    )
  if (form)
    return (
      <ScreenBody>
        <PageHead title={t("diario.newObservation")} sub={t("diario.journalOf", { name: patient.name })} back={back} />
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
          {obsWhen(n, day, tObs, locale)} · {firstName(n.creator.name)}
        </p>
        <Link href={`${diario}?ver=${n.id}`} className="cuidado-btn-ghost text-[0.9375rem]">
          {t("diario.viewDetail")}
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
    </li>
  )
  const left = (
    <>
      {counts.length > 0 && (
        <Choices
          legend={t("diario.filterLegend")}
          name="diario-filtro"
          options={[["all", t("diario.filterAll", { count: observations.length })] as const, ...counts.map(([k, n]) => [k, `${categoryPlural(tObs, k)} (${n})`] as const)]}
          icons={{ all: List, ...Object.fromEntries(CATEGORIES.map((c) => [c.key, c.icon])) }}
          value={filter}
          allowNone={false}
          onChange={(v) => setFilter((v as Category | "all") ?? "all")}
        />
      )}
      {news.error && <ErrorBox onRetry={() => void news.reload()}>{news.error}</ErrorBox>}
      {!news.items && !news.error && <div className="cuidado-skel h-40" aria-hidden="true" />}
      {news.items && observations.length === 0 && <Empty>{t("diario.empty")}</Empty>}
      {news.items &&
        observations.length > 0 &&
        groups.map((g, k) => (
          <Card key={g.from} label={`semana-${k}`}>
            <CardTitle id={`semana-${k}`} extra={g.items.length ? <span className="cuidado-tag bg-care-bg2 text-care-ink">{t("diario.observationCount", { count: g.items.length })}</span> : undefined}>
              {t(k === 0 ? "diario.thisWeek" : "diario.weekOf", { range: range(g.from, g.to, t, locale) })}
            </CardTitle>
            {g.items.length ? <ul className="mt-1 divide-y divide-care-line">{g.items.map(obsItem)}</ul> : <p className="mt-2 text-care-muted">{t("diario.noWeekObservations")}</p>}
            {k === groups.length - 1 && more && (
              <button type="button" className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]" onClick={() => setWeeks((w) => w + 4)}>
                {t("diario.earlierWeeks")}
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </Card>
        ))}
    </>
  )
  const right = (
    <>
      <Card label="preguntas" /* i18n-ignore: id de aria-labelledby, no se muestra */>
        <CardTitle id="preguntas" icon={CircleHelp} extra={pending.length ? <span className="cuidado-tag bg-care-purple-soft text-care-purple-ink">{t("diario.pendingCount", { count: pending.length })}</span> : undefined}>
          {t("diario.nextAppointment")}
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
          <p className="mt-2 text-care-muted">{t("diario.noQuestions")}</p>
        )}
        <p className="mt-1 text-[0.9375rem] text-care-muted">{t("diario.resolveHint")}</p>
        {!esPersonal(patient) && (
          <Link href={`${diario}/resumen`} className={`cuidado-btn ${btnSm} mt-3`}>
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            {t("diario.prepareSummary")}
          </Link>
        )}
      </Card>
      <Card label="compartir" /* i18n-ignore: id de aria-labelledby, no se muestra */>
        <CardTitle id="compartir" icon={Send}>
          {t("diario.share.title")}
        </CardTitle>
        <ul className="mt-2 divide-y divide-care-line">
          <li className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t("diario.share.mineTitle")}</span>
              <span className="block text-[0.9375rem] text-care-muted">{t("diario.share.mineBody")}</span>
            </span>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={(e) => { opener.current = e.currentTarget; setModal("mio") }} aria-label={t("diario.share.mineAria")}>
              <Copy className="h-5 w-5" aria-hidden="true" />
              {t("diario.share.viewCopy")}
            </button>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t("diario.share.familyTitle")}</span>
              <span className="block text-[0.9375rem] text-care-muted">{t("diario.share.familyBody")}</span>
            </span>
            <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={(e) => { opener.current = e.currentTarget; setModal("familia") }} aria-label={t("diario.share.familyAria")}>
              <Copy className="h-5 w-5" aria-hidden="true" />
              {t("diario.share.viewCopy")}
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
        title={t("diario.title")}
        sub={own ? t("diario.ownSubtitle") : t("diario.subtitle", { name: patient.name })}
        actions={
          <>
            <button type="button" className="cuidado-btn" disabled={!enabled} onClick={() => setForm(true)}>
              <Plus className="h-5 w-5" aria-hidden="true" />
              {t("diario.newObservation")}
            </button>
            {!esPersonal(patient) && (
              <Link href={`${diario}/resumen`} className="cuidado-btn-outline">
                <ClipboardList className="h-5 w-5" aria-hidden="true" />
                {t("diario.summaryForDoctor")}
              </Link>
            )}
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-5">{left}</div>
        <div className="min-w-0 space-y-5">{right}</div>
      </div>
      <Note>{t("diario.sharedNote", { own: own ? "yes" : "no", name: firstName(patient.name) })}</Note>
      <CareAssistanceSettings />
      <CopyDialog open={modal === "mio"} title={t("diario.share.mineTitle")} sub={t("diario.copyDialog.mineSub", { name: patient.name, date: texts.fecha })} text={texts.mio} onClose={() => setModal(null)} returnFocus={() => opener.current} />
      <CopyDialog open={modal === "familia"} title={t("diario.copyDialog.familyTitle")} sub={t("diario.copyDialog.familySub", { name: patient.name })} text={texts.familia} share onClose={() => setModal(null)} returnFocus={() => opener.current} />
    </ScreenBody>
  )
}

/** Diario: el de una persona (observaciones y notas privadas) o, sin persona, solo tus notas privadas. */
export function DiarioScreen({ patient, enabled, onDenied, profileName, startNew }: { patient: CarePatientSummary | null; enabled: boolean; onDenied: () => void; profileName: string | null; startNew: boolean }) {
  const t = useTranslations("careSummaries.diario")
  if (!patient)
    return (
      <ScreenBody>
        <PageHead title={t("title")} sub={t("privateSubtitle")} />
        <PrivateNotesBlock enabled={enabled} />
      </ScreenBody>
    )
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <DiarioCircle patient={patient} enabled={enabled} onDenied={onDenied} profileName={profileName} startNew={startNew} />
    </CareAssistanceProvider>
  )
}
