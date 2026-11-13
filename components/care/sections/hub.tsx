"use client"
import type { ReactNode } from "react"
import Link from "next/link"
import { BookOpen, CalendarDays, CheckCircle2, ChevronRight, HeartPulse, List, Pill, Stethoscope, Wallet } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import { capitalize, formatDateTime } from "@/lib/i18n/format"
import { textoCatalogo, textoDiagnosticos } from "@/lib/care/catalogos"
import { horaTexto } from "@/lib/care/hoy"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { personaLabel, type CircleItem } from "@/lib/care/quick-items"
import type { CareInstruction } from "@/lib/care/instructions"
import { CareDeliveries } from "../deliveries-panel"
import { CareAssistanceProvider } from "../assistance-provider"
import { firstName, type CarePerson } from "../proto/people"
import { useInstructions } from "../proto/use-instructions"
import { useFollow, type FollowState } from "../proto/use-follow"
import { useCircleItems, type CircleItemsState } from "../proto/items"
import { EnlaceSemana, ResumenSemana, useSemana } from "./semana"
import { usePersonalProfile } from "../proto/profile"
import { personTone } from "../frame/care-frame"
import { Card, CardTitle, ErrorBox, Note, PageHead, ScreenBody, SectionLink, Tag, btnSm } from "./ui"
import { habitName, OccasionRow, todayItems } from "./today"
import { PersonActions } from "./person-actions"
import { esPersonal, lugarDe } from "@/lib/care/personal"
import { SECCIONES_PERSONA, type SeccionPersona } from "../frame/secciones-persona"

type People = { yo: CarePerson | null; familiares: CarePerson[] }
const str = (v: unknown) => (typeof v === "string" ? v : "")
const todayKey = () => new Date().toLocaleDateString("en-CA")
/** «Martes, 3 de noviembre» · «Tuesday, November 3». */
const longDay = (v: string, locale: AppLocale) => capitalize(locale, formatDateTime(locale, new Date(v + "T12:00:00"), { weekday: "long", day: "numeric", month: "long" }))
// Ids de las tarjetas (aria-labelledby).
const ID = { hoy: "hoy", secciones: "secciones", sinHospital: "sin-hospital", espacio: "espacio", proxYo: "prox-yo" }

export const circleBase = (p: CarePatientSummary) => `/cuidado/${p.circleId}`

export function nextTurno(turnos: CircleItem[] | null) {
  const hoy = todayKey()
  return (turnos ?? []).filter((t) => str(t.data.fecha) >= hoy && str(t.data.fecha)).sort((a, b) => `${str(a.data.fecha)}${str(a.data.hora)}`.localeCompare(`${str(b.data.fecha)}${str(b.data.hora)}`))[0] ?? null
}
/** Días hasta un turno futuro (0 = hoy). */
export const untilDays = (fecha: string) => Math.round((Date.parse(fecha + "T00:00:00") - Date.parse(todayKey() + "T00:00:00")) / 86400000)
/** «hoy», «mañana», «en 3 días». */
export function untilText(fecha: string, t: Translator<"careToday">) {
  const faltan = untilDays(fecha)
  return faltan === 0 ? t("until.today") : faltan === 1 ? t("until.tomorrow") : t("until.inDays", { count: faltan })
}
export function UntilLabel({ fecha }: { fecha: string }) {
  const t = useTranslations("careToday")
  return <>{untilText(fecha, t)}</>
}
/** ADR-042: devuelve el texto como elemento (lo traduce UntilLabel) para que turnos.tsx lo siga usando como hijo de Tag. */
export function untilLabel(fecha: string) {
  return <UntilLabel fecha={fecha} />
}

export function ProximoTurnoCard({ turnos, href, id = "prox" }: { turnos: CircleItem[] | null; href?: string; id?: string }) {
  const tr = useTranslations("careToday.hub")
  const locale = useLocale()
  const t = nextTurno(turnos)
  if (!t) return null
  const d = t.data
  return (
    <Card label={id}>
      <CardTitle id={id} icon={CalendarDays} extra={<Tag tone="amber">{untilLabel(str(d.fecha))}</Tag>}>
        {tr("nextAppointment")}
      </CardTitle>
      <p className="mt-3 text-[1.125rem] font-medium">
        {str(d.medico) || tr("doctorAppointment")}
        {d.especialidad ? ` · ${textoCatalogo(locale, "especialidades", str(d.especialidad))}` : ""}
      </p>
      <p className="num text-care-muted">
        {longDay(str(d.fecha), locale)}
        {d.hora ? ` · ${horaTexto(locale, str(d.hora), false)}` : ""}
      </p>
      {href && (
        <Link href={href} className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]">
          {tr("seeAppointments")}
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      )}
    </Card>
  )
}

function Hoy({ patient, follow, records, enabled, big = false, title }: { patient: CarePatientSummary; follow: FollowState; records: CareInstruction[] | null; enabled: boolean; big?: boolean; title: string }) {
  const t = useTranslations("careToday")
  const tShell = useTranslations("careShell")
  const items = todayItems(follow.habits)
  const pending = items.filter((i) => !(i.occasion.history[0]?.outcome === "done")).length
  return (
    <Card label={ID.hoy}>
      <CardTitle id={ID.hoy} icon={CheckCircle2} extra={follow.habits && items.length > 0 ? <Tag>{pending === 0 ? t("hub.allLogged") : t("hub.notLoggedCount", { count: pending })}</Tag> : null}>
        {title}
      </CardTitle>
      {follow.error && (
        <div className="mt-3">
          <ErrorBox onRetry={() => void follow.reload()}>{follow.error} {t("day.notNothing")}</ErrorBox>
        </div>
      )}
      {!follow.habits && !follow.error && <div className="cuidado-skel mt-3 h-16" aria-hidden="true" />}
      {follow.habits && items.length === 0 && (
        <p className="mt-3 text-care-muted">{t("hub.nothingToday")}</p>
      )}
      {items.length > 0 && (
        <ul className="mt-1 divide-y divide-care-line" aria-labelledby={ID.hoy}>
          {items.map(({ habit, occasion }) => (
            <OccasionRow key={`${habit.schedule.id}:${occasion.key}`} habit={habit} occasion={occasion} name={habitName(habit, records)} follow={follow} enabled={enabled} big={big} />
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-care-line pt-3">
        <Note>{t("hub.countNote")}</Note>
        <Link href={`${circleBase(patient)}/habitos`} className="cuidado-btn-ghost text-[0.9375rem]">
          {tShell("sections.habitos.label")}
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  )
}

function Acciones({ items }: { items: { href: string; label: string; icon: typeof BookOpen }[] }) {
  const t = useTranslations("careToday.hub")
  return (
    <nav aria-label={t("quickActions")} className={`grid gap-2 lg:grid-cols-1 ${items.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {items.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className="cuidado-btn-outline min-h-16 flex-col gap-1 px-2 text-center text-[0.9375rem] leading-tight lg:min-h-12 lg:flex-row lg:justify-start lg:px-4">
          <Icon className="h-5 w-5" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  )
}

function Secciones({ patient, title, turnos, medicos, tramites }: { patient: CarePatientSummary; title: string; turnos: CircleItemsState; medicos: CircleItemsState; tramites: CircleItemsState }) {
  const t = useTranslations("careToday.hub")
  const tShell = useTranslations("careShell")
  const base = circleBase(patient)
  const hoy = todayKey()
  const prox = (turnos.items ?? []).filter((t) => str(t.data.fecha) >= hoy).length
  const pend = (tramites.items ?? []).filter((t) => !(Array.isArray(t.data.marcas) && (t.data.marcas as string[]).includes(hoy))).length
  // L9: la misma lista que el menú y la tira del celular, con el resumen de turnos y trámites.
  const resumen: Partial<Record<SeccionPersona, ReactNode>> = {
    turnos: turnos.items && medicos.items ? t("upcomingDoctors", { upcoming: prox, doctors: medicos.items.length }) : undefined,
    tramites: tramites.items ? t("pendingCount", { count: pend }) : undefined,
  }
  return (
    <Card label={ID.secciones}>
      <CardTitle id={ID.secciones}>{title}</CardTitle>
      <ul className="-mx-2 mt-2">
        {SECCIONES_PERSONA.map(({ slug, Icon, seccion }) => (
          <li key={slug}>
            <SectionLink href={`${base}/${slug}`} icon={Icon} title={tShell(`sections.${slug}.label`)} summary={resumen[slug] ?? tShell(`sections.${slug}.sub`)} seccion={seccion} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** CU-11: una persona cargada por la familia no recibe entregas del hospital; lo indicado se carga acá. */
function SinHospital({ patient, base }: { patient: CarePatientSummary; base: string }) {
  const t = useTranslations("careToday.hub")
  return (
    <Card label={ID.sinHospital}>
      <CardTitle id={ID.sinHospital} icon={Stethoscope}>
        {t("noHospitalTitle")}
      </CardTitle>
      <p className="mt-2 text-care-muted">{t("noHospitalBody", { name: firstName(patient.name) })}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={`${base}/medicacion`} className={`cuidado-btn-outline ${btnSm}`}>
          <Pill className="h-5 w-5" aria-hidden="true" />
          {t("addMedication")}
        </Link>
        <Link href={`${base}/turnos`} className={`cuidado-btn-outline ${btnSm}`}>
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
          {t("theirDoctors")}
        </Link>
      </div>
    </Card>
  )
}

/* ── Inicio de una persona del círculo («Hoy», mockup 16) ── */
export function CircleHub({ patient, people, profileName, enabled, onDenied }: { patient: CarePatientSummary; people: People; profileName: string | null; enabled: boolean; onDenied: () => void }) {
  const t = useTranslations("careToday")
  const locale = useLocale()
  const esYo = patient.role === "patient"
  const turnos = useCircleItems(patient, "turno", enabled)
  const medicos = useCircleItems(patient, "medico", enabled)
  const tramites = useCircleItems(patient, "tramite", enabled)
  const profile = usePersonalProfile(enabled)
  const instructions = useInstructions(patient, enabled, onDenied)
  const follow = useFollow(patient, enabled, onDenied)
  const hoy = (title: string, big = false) => <Hoy patient={patient} follow={follow} records={instructions.records} enabled={enabled} big={big} title={title} />
  const secciones = (title: string) => <Secciones patient={patient} title={title} turnos={turnos} medicos={medicos} tramites={tramites} />
  const base = circleBase(patient)
  const diario = esYo ? "/cuidado/diario" : `${base}/diario`
  const name = profileName ? firstName(profileName) : ""
  const others = people.familiares.map((p) => (p.homonym ? `${p.name} (${lugarDe(p)})` : p.name))
  const medico = esPersonal(patient) ? (
    <SinHospital patient={patient} base={base} />
  ) : (
    <CareDeliveries patient={patient} enabled={enabled} onDenied={onDenied} onIncorporated={() => void instructions.reload()} turnos={turnos.items} simple={esYo} summaryHref={`${base}/diario/resumen`} />
  )
  if (esYo)
    return (
      <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
        <ScreenBody>
          <PageHead
            title={name ? t("home.helloNamed", { name }) : t("home.hello")}
            sub={others.length ? t("hub.spaceCaring", { count: others.length, rest: others.slice(0, -1).join(t("hub.spaceCaringSeparator")), last: others.at(-1) ?? "" }) : t("hub.spacePlace", { place: lugarDe(patient) })}
          />
          {hoy(t("hub.todayOwn"), true)}
          <ProximoTurnoCard turnos={turnos.items} id={ID.proxYo} />
          {medico}
          <Acciones items={[{ href: `${diario}?nueva=1`, label: t("hub.noteHowIAm"), icon: BookOpen }, { href: "/cuidado/gastos", label: t("hub.myExpenses"), icon: Wallet }]} />
          <details className="cuidado-card p-5">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
              <List className="h-5 w-5 text-care-purple-ink" aria-hidden="true" />
              {t("hub.seeAll")}
            </summary>
            {secciones(t("hub.allYours"))}
          </details>
        </ScreenBody>
      </CareAssistanceProvider>
    )
  return (
    <CareAssistanceProvider circle={patient.circleId} enabled={enabled} onDenied={onDenied} settings={false}>
      <ScreenBody wide>
        <PageHead
          title={personaLabel(patient.name, profile.data?.personas?.[patient.circleId])}
          sub={
            <>
              {t("hub.personYouCare", { place: lugarDe(patient) })}
              {textoDiagnosticos(locale, patient.person) && <span className="block">{t("hub.diagnoses", { list: textoDiagnosticos(locale, patient.person) })}</span>}
            </>
          }
        />
        <PersonActions patient={patient} profile={profile} />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0 space-y-5">
            {hoy(t("hub.todayWithDate", { date: longDay(todayKey(), locale) }))}
            {medico}
          </div>
          <div className="min-w-0 space-y-5">
            <ProximoTurnoCard turnos={turnos.items} href={`${base}/turnos`} />
            <Acciones
              items={[
                { href: `${diario}?nueva=1`, label: t("hub.newNote"), icon: BookOpen },
                { href: `${base}/gastos`, label: t("hub.addExpense"), icon: Wallet },
                { href: `${base}/turnos?nuevo=1`, label: t("hub.addAppointment"), icon: CalendarDays },
              ]}
            />
            {secciones(t("hub.allAbout", { name: firstName(patient.name) }))}
          </div>
        </div>
      </ScreenBody>
    </CareAssistanceProvider>
  )
}

/* ── Piezas del inicio de la cuidadora (components/care/hoy/inicio.tsx, C1) ── */
// «Cómo estás vos» en el inicio de la cuidadora, en violeta (C1). C2 (ADR-038, C-08b): muestra el puntaje del check-in
// semanal y si subió o bajó; sin el de esta semana, invita a hacerlo.
export function TuEspacio({ enabled }: { enabled: boolean }) {
  const t = useTranslations("careToday.hub")
  const s = useSemana(enabled)
  return (
    <Card label={ID.espacio} className="space-y-3">
      <CardTitle id={ID.espacio} icon={HeartPulse}>
        {t("howYouAre")}
      </CardTitle>
      {s.error ? <ErrorBox onRetry={() => void s.reload()}>{s.error}</ErrorBox> : s.data ? <ResumenSemana s={s} /> : <div className="cuidado-skel h-20" aria-hidden="true" />}
      <div className="flex flex-wrap items-center gap-2">
        {/* Siempre hay una entrada al check-in, aunque no se haya podido consultar la semana. */}
        <EnlaceSemana s={s} />
        <Link href="/cuidado/diario" className={`cuidado-btn-outline ${btnSm}`}>
          <BookOpen className="h-5 w-5" aria-hidden="true" />
          {t("privateNotes")}
        </Link>
      </div>
      <p className="text-[0.9375rem] text-care-muted">{t("onlyYou")}</p>
    </Card>
  )
}

export function PersonaCard({ p, enabled }: { p: CarePerson; enabled: boolean }) {
  const tr = useTranslations("careToday")
  const turnos = useCircleItems(p, "turno", enabled)
  const t = nextTurno(turnos.items)
  const tone = personTone(p)
  return (
    <li>
      <Link href={`/cuidado/${p.circleId}`} className="cuidado-card cuidado-nav-item flex items-center gap-4 p-4 hover:bg-care-bg2" style={{ boxShadow: `inset 4px 0 0 ${tone.ring}` }}>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.125rem] font-medium" style={{ color: tone.ink }}>
            {p.name}
          </span>
          <span className="block text-care-muted">{turnos.items ? (t ? tr("hub.nextIn", { until: untilText(str(t.data.fecha), tr) }) : tr("hub.noUpcoming")) : "…"}</span>
          <span className="block text-[0.9375rem] text-care-muted">{lugarDe(p)}</span>
        </span>
        <ChevronRight className="h-5 w-5 text-care-subtle" aria-hidden="true" />
      </Link>
    </li>
  )
}
