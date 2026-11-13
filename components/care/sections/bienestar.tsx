"use client"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { Bell, Briefcase, Check, Heart, LifeBuoy, Mail, MessageCircle, Mic, Moon, PenLine, Pencil, Phone, Stethoscope, UserRound } from "lucide-react"
import type { PersonalProfile } from "@/lib/care/quick-items"
import { ENFERMEDADES_PROPIAS, GENEROS, elegirEnfermedad, opcionesCatalogo, textoCatalogo } from "@/lib/care/catalogos"
import { coincideLugar, lugarTexto, porCercania } from "@/lib/care/location"
import { recursosApoyo, redDeEjemplo } from "@/lib/care/content/localized"
import { likeLabel } from "@/lib/care/wellbeing"
import { useFormat } from "@/lib/i18n/use-format"
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { useToast } from "../proto/shell"
import type { PersonalProfileState } from "../proto/profile"
import { Card, CardTitle, Choices, DateParts, Especialidad, ModeToggle, Note, btnSm } from "./ui"

// Bienestar (mockup 20): «Hoy» y «Mi perfil de bienestar» con el contenido de ejemplo del prototipo. Los
// textos, opciones y lo que se guarda en el perfil personal se conservan; cambia la forma.

const sm = btnSm
const slug = (t: string) => "bi-" + t.normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40)
const chips = (legend: string, options: readonly (readonly [string, string])[], value: string | null | undefined, onPick: (v: string) => void, hint?: string) => (
  <Choices legend={legend} name={slug(legend)} options={options} value={value ?? null} allowNone={false} hint={hint} onChange={(v) => v && onPick(v)} />
)

function Honest({ open, title, text, onClose }: { open: boolean; title: string; text: string; onClose: () => void }) {
  const t = useTranslations("careWellbeing")
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent className="cuidado-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle className="cuidado-title text-[1.375rem]">{title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line text-[1rem] text-care-ink">{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction className="cuidado-btn">{t("honest.ok")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** «¿Tenés a alguien con quién hablar?»: texto fijo, sin promesa de atención humana (riesgo R2). */
export function SosCard({ pais }: { pais?: string | null }) {
  const t = useTranslations("careWellbeing"), locale = useLocale()
  const [sos, setSos] = useState<"" | "now" | "turno">("")
  // CU-10: el número de emergencias y las líneas verificadas salen del país del perfil (el idioma solo cambia los textos).
  const r = recursosApoyo(pais, locale)
  const ahora = [
    // Sin país cargado se conserva la referencia de Argentina, el país base del producto (CU-00).
    r.emergencia ? t("sos.callNow", { number: r.emergencia.numero, service: r.emergencia.nombre.toLocaleLowerCase(locale), country: r.paisNombre ?? "" }) : pais ? t("sos.callLocal") : t("sos.callLocalArgentina"),
    ...r.lineas.map((l) => `${l.nombre}: ${l.numero}. ${l.detalle}`),
    t("sos.reachOut"),
    t("sos.noLiveSupport"),
  ].join("\n\n")
  return (
    <section aria-labelledby="sos" className="rounded-3xl bg-[#2a2148] p-5 text-[#f5f4fb]">
      <h2 id="sos" className="flex items-center gap-2 text-[1.0625rem] font-medium">
        <LifeBuoy className="h-5 w-5" aria-hidden="true" />
        {t("sos.title")}
      </h2>
      <p className="mt-1 text-[0.9375rem] text-[#dcd6f5]">{t("sos.intro")}</p>
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" className="cuidado-btn w-full" onClick={() => setSos("now")}>
          {t("sos.now")}
        </button>
        <button type="button" className="min-h-12 w-full rounded-[14px] border border-[#f5f4fb66] px-4 text-[#f5f4fb] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#f5f4fb]" onClick={() => setSos("turno")}>
          {t("sos.appointment")}
        </button>
      </div>
      <Honest open={sos === "now"} title={t("sos.nowTitle")} text={ahora} onClose={() => setSos("")} />
      <Honest open={sos === "turno"} title={t("sos.appointmentTitle")} text={t("sos.appointmentText")} onClose={() => setSos("")} />
    </section>
  )
}

/** Interruptor Voz / Manual del check-in (contenido de ejemplo): la voz no sale del teléfono (CU-09). */
export function CheckinVoice() {
  const t = useTranslations("careWellbeing")
  const [voz, setVoz] = useState(true)
  const [hint, setHint] = useState(false)
  const option = (on: boolean) => `flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[0.9375rem] ${on ? "bg-care-surface font-medium text-care-ink shadow-sm ring-1 ring-care-line-strong" : "text-care-muted"}`
  return (
    <div className="space-y-2">
      <div role="group" aria-label={t("answerMode.label")} className="flex gap-1 rounded-2xl border border-care-line bg-care-bg2 p-1">
        <button type="button" aria-pressed={voz} className={option(voz)} onClick={() => setVoz(true)}>
          <Mic className="h-4 w-4" aria-hidden="true" />
          {t("answerMode.voice")}
        </button>
        <button type="button" aria-pressed={!voz} className={option(!voz)} onClick={() => setVoz(false)}>
          <PenLine className="h-4 w-4" aria-hidden="true" />
          {t("answerMode.manual")}
        </button>
      </div>
      {voz && (
        <button type="button" className={`cuidado-btn-outline ${sm} w-full`} aria-expanded={hint} onClick={() => setHint(true)}>
          <Mic className="h-5 w-5" aria-hidden="true" />
          {t("answerMode.tellDay")}
        </button>
      )}
      {voz && hint && <Note icon={Mic}>{t("answerMode.privacy")}</Note>}
    </div>
  )
}

/** «Antes de empezar, contanos un poco de vos» (solo si falta completar). */
export function SobreVos({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const t = useTranslations("careWellbeing"), locale = useLocale()
  const d = profile.data
  const [v, setV] = useState({ nacimiento: "", genero: "", cuidadoDividido: "" as "" | "si" | "no" })
  if (!d || (d.genero && d.cuidadoDividido)) return null
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="sobre-vos">
      <CardTitle id="sobre-vos" icon={UserRound}>
        {t("aboutYou.title")}
      </CardTitle>
      <p className="mt-1 text-care-muted">{t("aboutYou.intro")}</p>
      <div className="mt-4 space-y-4">
        <DateParts id="sp-nacimiento" legend={t("aboutYou.birthDate")} value={v.nacimiento || d.nacimiento || ""} onChange={(x) => setV((y) => ({ ...y, nacimiento: x }))} />
        {chips(t("aboutYou.gender"), opcionesCatalogo(locale, "generos", GENEROS).map((o) => [o.valor, o.texto] as const), v.genero || d.genero, (x) => setV((y) => ({ ...y, genero: x })))}
        {chips(t("aboutYou.shared"), [["si", t("answers.yes")], ["no", t("aboutYou.alone")]], v.cuidadoDividido || d.cuidadoDividido, (x) => setV((y) => ({ ...y, cuidadoDividido: x as "si" | "no" })))}
        <button
          type="button"
          className="cuidado-btn w-full sm:w-auto"
          onClick={() =>
            profile
              .save({ nacimiento: v.nacimiento || d.nacimiento || null, genero: v.genero || d.genero || null, cuidadoDividido: (v.cuidadoDividido || d.cuidadoDividido || null) as "si" | "no" | null })
              .then(() => toast(t("aboutYou.saved")))
              .catch((e) => toast((e as Error).message, "error"))
          }
        >
          {t("aboutYou.save")}
        </button>
      </div>
    </Card>
  )
}

/* «Tu salud también importa» (ms1–ms5, ms-res): preguntas que se abren de a una, como en el prototipo. */
type Salud = NonNullable<PersonalProfile["salud"]>
function Step({ title, icon: Icon, children }: { title: string; icon?: typeof Heart; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-2xl bg-care-bg2 p-4">
      <p className="flex items-center gap-2 text-[0.9375rem] font-medium text-care-muted">
        {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
        {title}
      </p>
      {children}
    </div>
  )
}
/** «Otra»: se escribe o se dicta con el micrófono del teclado (la voz no sale del teléfono, CU-09). Se guarda al salir del campo. */
function OtraEnfermedad({ saved, voz, onSave }: { saved: string; voz: boolean; onSave: (t: string) => void }) {
  const t = useTranslations("careWellbeing")
  const [v, setV] = useState(saved)
  return (
    <div>
      <label className="cuidado-label" htmlFor="salud-otra">
        {voz ? t("health.otherVoice") : t("health.other")}
      </label>
      <input id="salud-otra" className="cuidado-field" maxLength={200} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== saved && onSave(v.trim())} />
    </div>
  )
}
const hoyLocal = () => new Date().toLocaleDateString("en-CA")

/** C2: con alguna enfermedad crónica guardada con consentimiento, una invitación a cargar los propios controles. */
export function TusControles({ profile }: { profile: PersonalProfileState }) {
  const t = useTranslations("careWellbeing"), locale = useLocale()
  const s: Salud = profile.data?.salud ?? {}
  // Lo elegido de la lista se muestra en el idioma de la pantalla; lo escrito en «otra», tal cual.
  const lista = [...(s.enfermedades ?? []).filter((e) => e !== "ninguna" && e !== "otra").map((e) => textoCatalogo(locale, "enfermedades", e)), ...(s.enfermedadOtra ? [s.enfermedadOtra] : [])]
  if (!profile.data?.saludConsentimiento || !lista.length) return null
  const texto = lista.length > 1 ? t("health.conditionList", { count: lista.length, head: lista.slice(0, -1).join(", "), last: lista.at(-1) ?? "" }) : lista[0]
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="controles" className="space-y-3">
      <CardTitle id="controles" icon={Stethoscope}>
        {t("controls.title")}
      </CardTitle>
      <p>{t("controls.text", { conditions: texto })}</p>
      <Link href="/cuidado/turnos?nuevo=1" className={`cuidado-btn-outline ${btnSm}`}>
        {t("controls.add")}
      </Link>
    </Card>
  )
}

export function SaludPropia({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const t = useTranslations("careWellbeing"), locale = useLocale()
  const privacidad = t("health.privacy")
  const s: Salud = profile.data?.salud ?? {}
  const [voz, setVoz] = useState(false)
  const set = (patch: Partial<Salud>) => profile.save({ salud: { ...s, ...patch } }).catch((e) => toast((e as Error).message, "error"))
  const guardar = (patch: Partial<PersonalProfile>) => profile.save(patch).catch((e) => toast((e as Error).message, "error"))
  const consentida = Boolean(profile.data?.saludConsentimiento)
  // Enfermedades guardadas antes de pedir consentimiento (CU-11): se conservan solo si la persona acepta.
  const previas = !consentida && Boolean(s.enfermedades?.some((e) => e !== "ninguna") || s.enfermedadOtra)
  const [sinResponder, setSinResponder] = useState(false)
  // i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran
  const show2 = Boolean(s.sueno && (!["menos de 4h", "4-5h"].includes(s.sueno) || s.lectura))
  const show3 = show2 && Boolean(s.consulta)
  const show4 = show3 && Boolean(s.presion)
  const show5 = show4 && Boolean(s.hobbyFrecuencia)
  const done = show5 && Boolean(s.actividades)
  // CU-10: actividades de ejemplo de la ciudad del perfil (o del país); sin lugar, las primeras del ejemplo.
  const donde = { pais: profile.data?.pais ?? "", ciudad: profile.data?.ciudad ?? "" }
  const cerca = porCercania(redDeEjemplo(locale).encuentros.filter((e) => !lugarTexto(donde) || coincideLugar(e, donde)), donde).slice(0, 3)
  const toggle = (list: string[] | undefined, v: string) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v])
  // Valores guardados en español; `label` los muestra en el idioma de la pantalla.
  const multi = (legend: string, options: string[], list: string[] | undefined, onPick: (v: string) => void, label: (v: string) => string) => (
    <fieldset>
      <legend className="cuidado-label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = (list ?? []).includes(o)
          return (
            <button key={o} type="button" aria-pressed={on} className={`cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`} onClick={() => onPick(o)}>
              {on && <Check className="h-4 w-4" aria-hidden="true" />}
              {label(o)}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="salud" className="space-y-4">
      <CardTitle id="salud" icon={Stethoscope}>
        {t("health.title")}
      </CardTitle>
      <p className="text-care-muted">{t("health.intro")}</p>
      {/* i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran */}
      <Step title={t("health.start")}>{chips(t("health.sleep"), [["menos de 4h", t("health.sleepOptions.under4")], ["4-5h", t("health.sleepOptions.from4to5")], ["6-7h", t("health.sleepOptions.from6to7")], ["8h+", t("health.sleepOptions.over8")]], s.sueno, (v) => void set({ sueno: v }))}</Step>
      {/* i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran */}
      {s.sueno && ["menos de 4h", "4-5h"].includes(s.sueno) && (
        <div className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
          <p className="flex items-center gap-2 font-medium text-care-purple-ink">
            <Moon className="h-5 w-5" aria-hidden="true" />
            {t("health.idea")}
          </p>
          <p>{t("health.ideaText")}</p>
          {chips(t("health.reading"), [["si", t("health.readingYes")], ["no", t("health.notNow")]], s.lectura, (v) => void set({ lectura: v as "si" | "no" }))}
          {s.lectura === "si" && (
            <Link href="/cuidado/para-vos" className="cuidado-card cuidado-nav-item block p-4 hover:bg-care-bg2">
              <span className="block text-[0.9375rem] text-care-muted">{t("health.tonight")}</span>
              <span className="block font-medium">{t("health.tonightTitle")}</span>
            </Link>
          )}
        </div>
      )}
      {show2 && (
        <Step title={t("health.yourHealth")}>
          {/* C2 (minuta del 29/10, ADR-038): las enfermedades crónicas son un dato de salud; se guardan solo con
              consentimiento explícito, que se puede retirar borrando lo guardado. */}
          {consentida ? (
            <>
              <ModeToggle onChange={setVoz} />
              {multi(t("health.chronic"), [...ENFERMEDADES_PROPIAS, "ninguna"], s.enfermedades, (e) => void set({ enfermedades: elegirEnfermedad(s.enfermedades, e) }), (e) => textoCatalogo(locale, "enfermedades", e))}
              {(voz || s.enfermedades?.includes("otra")) && <OtraEnfermedad key={s.enfermedadOtra ?? ""} saved={s.enfermedadOtra ?? ""} voz={voz} onSave={(t) => set({ enfermedadOtra: t, enfermedades: t && !s.enfermedades?.includes("otra") ? elegirEnfermedad(s.enfermedades, "otra") : s.enfermedades })} />}
              <button type="button" className={`cuidado-btn-ghost -ml-3 ${btnSm}`} onClick={() => void guardar({ salud: { ...s, enfermedades: [], enfermedadOtra: "" }, saludConsentimiento: null })}>
                {t("health.withdraw")}
              </button>
            </>
          ) : previas ? (
            <div role="group" aria-label={t("health.consentLabel")} className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
              <p className="font-medium">{t("health.alreadySaved")}</p>
              <p className="text-[0.9375rem]">{privacidad} {t("health.keepQuestion")}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`cuidado-btn ${btnSm}`} onClick={() => void guardar({ saludConsentimiento: { fecha: hoyLocal() } })}>
                  {t("health.keep")}
                </button>
                <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => void guardar({ salud: { ...s, enfermedades: [], enfermedadOtra: "" } })}>
                  {t("health.delete")}
                </button>
              </div>
            </div>
          ) : !sinResponder ? (
            <div role="group" aria-label={t("health.consentLabel")} className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
              <p className="font-medium">{t("health.chronic")}</p>
              <p className="text-[0.9375rem]">{t("health.optional")} {privacidad}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`cuidado-btn ${btnSm}`} onClick={() => void guardar({ saludConsentimiento: { fecha: hoyLocal() } })}>
                  {t("health.answer")}
                </button>
                <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setSinResponder(true)}>
                  {t("health.skip")}
                </button>
              </div>
            </div>
          ) : null}
          {/* i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran */}
          {chips(t("health.lastVisit"), [["este mes", t("health.lastVisitOptions.thisMonth")], ["3 meses", t("health.lastVisitOptions.months3")], ["6 meses", t("health.lastVisitOptions.months6")], ["+1 año", t("health.lastVisitOptions.overYear")]], s.consulta, (v) => void set({ consulta: v }))}
        </Step>
      )}
      {/* i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran */}
      {show3 && <Step title={t("health.quick")}>{chips(t("health.pressure"), [["esta semana", t("health.pressureOptions.thisWeek")], ["este mes", t("health.pressureOptions.thisMonth")], ["no recuerdo", t("health.pressureOptions.dontRemember")], ["sin tensiómetro", t("health.pressureOptions.noMonitor")]], s.presion, (v) => void set({ presion: v }))}</Step>}
      {show4 && (
        <Step title={t("health.moments")}>
          {/* i18n-ignore: valores guardados en español; se muestran con likeLabel */}
          {multi(t("health.hobby"), ["🎨 manualidades", "📚 leer", "🌿 plantas", "🚶 caminar", "🎶 música", "🍳 cocinar", "ninguno"], s.hobbies, (h) => void set({ hobbies: toggle(s.hobbies, h) }), (h) => likeLabel(t, locale, h))}
          {/* i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran */}
          {chips(t("health.hobbySince"), [["esta semana", t("health.hobbySinceOptions.thisWeek")], ["hace semanas", t("health.hobbySinceOptions.weeks")], ["hace meses", t("health.hobbySinceOptions.months")], ["ni lo recordaba", t("health.hobbySinceOptions.forgot")]], s.hobbyFrecuencia, (v) => void set({ hobbyFrecuencia: v }))}
        </Step>
      )}
      {show5 && <Step title={t("health.near")}>{chips(t("health.activities"), [["si", t("health.activitiesYes")], ["no", t("health.notNow")]], s.actividades, (v) => void set({ actividades: v as "si" | "no" }), t("health.activitiesHint"))}</Step>}
      {done && s.actividades === "si" && (
        <div className="space-y-3">
          <h3 className="font-medium">{t("health.activitiesTitle")}</h3>
          <p className="rounded-2xl bg-care-amber-soft px-4 py-3 text-[0.9375rem]">{t("health.activitiesExample")}</p>
          <ul className="space-y-2" aria-label={t("health.activitiesLabel")}>
            {cerca.map((e) => (
              <li key={e.id} className="rounded-2xl border border-care-line p-4">
                <p className="text-[0.9375rem] text-care-muted">
                  {e.cupo} · {e.cuando}
                </p>
                <p className="font-medium">{e.titulo}</p>
              </li>
            ))}
          </ul>
          {!lugarTexto(donde) && (
            <Link href="/cuidado/perfil" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
              {t("health.activitiesPlace")}
            </Link>
          )}
        </div>
      )}
      {done && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 font-medium text-care-green-ink">
            <Check className="h-5 w-5" aria-hidden="true" />
            {t("health.done")}
          </p>
          <p>{t("health.thanks")}</p>
          {/* i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran */}
          {["no recuerdo", "sin tensiómetro"].includes(s.presion ?? "") && <p className="rounded-2xl bg-care-rose-soft p-3 text-[0.9375rem]">{t("health.pressureReminder")}</p>}
          {/* i18n-ignore: valores que se guardan en español (códigos del perfil), no se muestran */}
          {["6 meses", "+1 año"].includes(s.consulta ?? "") && <p className="rounded-2xl bg-care-purple-soft p-3 text-[0.9375rem]">{t("health.visitReminder")}</p>}
        </div>
      )}
    </Card>
  )
}

export function MedicoCabecera({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const t = useTranslations("careWellbeing"), locale = useLocale()
  const m = profile.data?.medicoCabecera ?? null
  const [edit, setEdit] = useState(false)
  const [later, setLater] = useState(false)
  const [v, setV] = useState({ nombre: "", especialidad: "", telefono: "", mail: "" })
  const tel = (m?.telefono ?? "").replace(/\D/g, "")
  if (later && !m) return null
  const input = (k: keyof typeof v, label: string, type = "text", max = 200) => (
    <div>
      <label className="cuidado-label" htmlFor={`mc-${k}`}>
        {label}
      </label>
      <input id={`mc-${k}`} className="cuidado-field" type={type} maxLength={max} value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
    </div>
  )
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="cabecera" className="space-y-3">
      <CardTitle id="cabecera" icon={Stethoscope}>
        {t("doctor.title")}
      </CardTitle>
      {m && !edit ? (
        <>
          <div>
            <p className="font-medium">{m.nombre || "—"}</p>
            <p className="text-[0.9375rem] text-care-muted">{m.especialidad ? textoCatalogo(locale, "especialidades", m.especialidad) : t("doctor.defaultSpecialty")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {tel && (
              <a href={`tel:${tel}`} className={`cuidado-btn-outline ${sm}`}>
                <Phone className="h-5 w-5" aria-hidden="true" />
                {t("doctor.call", { phone: m.telefono })}
              </a>
            )}
            {tel && (
              <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" className={`cuidado-btn-outline ${sm}`}>
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
                {"WhatsApp"}
              </a>
            )}
            {m.mail && (
              <a href={`mailto:${m.mail}`} className={`cuidado-btn-outline ${sm}`}>
                <Mail className="h-5 w-5" aria-hidden="true" />
                {t("doctor.email")}
              </a>
            )}
            <button
              type="button"
              className={`cuidado-btn-ghost ${sm}`}
              onClick={() => {
                setV({ nombre: m.nombre, especialidad: m.especialidad, telefono: m.telefono, mail: m.mail })
                setEdit(true)
              }}
            >
              <Pencil className="h-5 w-5" aria-hidden="true" />
              {t("doctor.edit")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-care-muted">{t("doctor.intro")}</p>
          {input("nombre", t("doctor.name"))}
          <Especialidad id="mc-especialidad" value={v.especialidad} onChange={(x) => setV((y) => ({ ...y, especialidad: x }))} />
          {input("telefono", t("doctor.phone"), "tel", 60)}
          {input("mail", t("doctor.emailOptional"), "email", 320)}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              className="cuidado-btn sm:flex-1"
              onClick={() => {
                if (!v.nombre.trim() || !v.telefono.trim()) return toast(t("doctor.missing"), "error")
                profile
                  .save({ medicoCabecera: v })
                  .then(() => {
                    setEdit(false)
                    toast(t("doctor.saved"))
                  })
                  .catch((e) => toast((e as Error).message, "error"))
              }}
            >
              {t("doctor.save")}
            </button>
            <button type="button" className="cuidado-btn-outline" onClick={() => (edit ? setEdit(false) : setLater(true))}>
              {t("doctor.later")}
            </button>
          </div>
        </>
      )}
    </Card>
  )
}

export function Ingresos({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const t = useTranslations("careWellbeing")
  const [cap, setCap] = useState(false)
  const val = profile.data?.ingresos ?? null
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="ingresos" className="space-y-3">
      <CardTitle id="ingresos" icon={Briefcase}>
        {t("income.title")}
      </CardTitle>
      <p className="text-care-muted">{t("income.intro")}</p>
      {chips(t("income.legend"), [["si", t("income.options.yes")], ["parcial", t("income.options.partly")], ["no", t("income.options.no")]], val, (v) => {
        setCap(true)
        void profile.save({ ingresos: v as "si" | "parcial" | "no" }).catch((e) => toast((e as Error).message, "error"))
      })}
      {(cap || val) && (
        <div className="space-y-2 rounded-2xl bg-care-green-soft p-4">
          <p className="font-medium">{t("income.training")}</p>
          <p className="text-[0.9375rem]">{t("income.trainingText")}</p>
          <button type="button" className={`cuidado-btn-outline ${sm}`} onClick={() => toast(t("income.trainingToast"), "info")}>
            <Bell className="h-5 w-5" aria-hidden="true" />
            {t("income.trainingMore")}
          </button>
        </div>
      )}
    </Card>
  )
}

// «Cómo te afecta cuidar» (4 preguntas) se reemplazó por la escala de sobrecarga (CU-10,
// components/care/sections/sobrecarga.tsx). Las respuestas guardadas en `test` se conservan.
export function Recordatorios({ escala }: { escala?: { proxima: string; toca: boolean } | null }) {
  const t = useTranslations("careWellbeing"), fmt = useFormat()
  const dia = (d: string) => fmt.dateTime(d + "T12:00:00Z", { day: "numeric", month: "long", timeZone: "UTC" })
  return (
    // i18n-ignore: «label» de Card es el id de aria-labelledby, no texto
    <Card label="recs">
      <CardTitle id="recs" icon={Bell}>
        {t("reminders.title")}
      </CardTitle>
      {escala ? (
        <div className="mt-2 space-y-2">
          <p>{escala.toca ? t("reminders.due") : t("reminders.next", { date: dia(escala.proxima) })}</p>
          {escala.toca && (
            <Link href="/cuidado/bienestar/sobrecarga" className={`cuidado-btn ${sm}`}>
              {t("reminders.takeNow")}
            </Link>
          )}
          <p className="text-[0.9375rem] text-care-muted">{t("reminders.inApp")}</p>
        </div>
      ) : (
        <p className="mt-2 text-care-muted">{t("reminders.none")}</p>
      )}
    </Card>
  )
}
