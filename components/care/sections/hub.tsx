"use client"
import type { ReactNode } from "react"
import Link from "next/link"
import { BellRing, BookOpen, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, FlaskConical, HeartPulse, List, Pill, Plus, Stethoscope, UserPlus, Users, Wallet } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { personaLabel, type CircleItem } from "@/lib/care/quick-items"
import type { CareInstruction } from "@/lib/care/instructions"
import { CareDeliveries } from "../deliveries-panel"
import { CareAssistanceProvider } from "../assistance-provider"
import { firstName, type CarePerson } from "../proto/people"
import { useInstructions } from "../proto/use-instructions"
import { useFollow, type FollowState } from "../proto/use-follow"
import { useCircleItems, type CircleItemsState } from "../proto/items"
import { useOwnWellbeing } from "../proto/own-wellbeing"
import { useOwnTurnos, usePersonalProfile } from "../proto/profile"
import { personTone } from "../frame/care-frame"
import { Mascota } from "../frame/pieces"
import { Card, CardTitle, Empty, ErrorBox, Note, PageHead, ScreenBody, SectionLink, Tag, btnSm } from "./ui"
import { habitName, OccasionRow, todayItems } from "./today"
import { PersonActions } from "./person-actions"
import { diagnosticosTexto, esPersonal, lugarDe } from "@/lib/care/personal"
import { seccionDe } from "@/lib/care/secciones"

type People = { yo: CarePerson | null; familiares: CarePerson[] }
const str = (v: unknown) => (typeof v === "string" ? v : "")
const todayKey = () => new Date().toLocaleDateString("en-CA")
const longDay = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const circleBase = (p: CarePatientSummary) => `/cuidado/${p.circleId}`
/** Volver al inicio: para la persona titular su inicio es «Inicio»; para quien cuida, el de esa persona. */
export const hubBack = (p: CarePatientSummary) => (p.role === "patient" ? { href: "/cuidado", label: "Inicio" } : { href: circleBase(p), label: `Inicio de ${firstName(p.name)}` })

export function nextTurno(turnos: CircleItem[] | null) {
  const hoy = todayKey()
  return (turnos ?? []).filter((t) => str(t.data.fecha) >= hoy && str(t.data.fecha)).sort((a, b) => `${str(a.data.fecha)}${str(a.data.hora)}`.localeCompare(`${str(b.data.fecha)}${str(b.data.hora)}`))[0] ?? null
}
export function untilLabel(fecha: string) {
  const faltan = Math.round((Date.parse(fecha + "T00:00:00") - Date.parse(todayKey() + "T00:00:00")) / 86400000)
  return faltan === 0 ? "hoy" : faltan === 1 ? "mañana" : `en ${faltan} días`
}

export function ProximoTurnoCard({ turnos, href, id = "prox" }: { turnos: CircleItem[] | null; href?: string; id?: string }) {
  const t = nextTurno(turnos)
  if (!t) return null
  const d = t.data
  return (
    <Card label={id}>
      <CardTitle id={id} icon={CalendarDays} extra={<Tag tone="amber">{untilLabel(str(d.fecha))}</Tag>}>
        Próximo turno
      </CardTitle>
      <p className="mt-3 text-[1.125rem] font-medium">
        {str(d.medico) || "Turno médico"}
        {d.especialidad ? ` · ${str(d.especialidad)}` : ""}
      </p>
      <p className="num text-care-muted">
        {capital(longDay(str(d.fecha)))}
        {d.hora ? ` · ${str(d.hora)}` : ""}
      </p>
      {href && (
        <Link href={href} className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]">
          Ver turnos y médicos
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      )}
    </Card>
  )
}

function Hoy({ patient, follow, records, enabled, big = false, title }: { patient: CarePatientSummary; follow: FollowState; records: CareInstruction[] | null; enabled: boolean; big?: boolean; title: string }) {
  const items = todayItems(follow.habits)
  const pending = items.filter((i) => !(i.occasion.history[0]?.outcome === "done")).length
  return (
    <Card label="hoy">
      <CardTitle id="hoy" icon={CheckCircle2} extra={follow.habits && items.length > 0 ? <Tag>{pending === 0 ? "todo con registro" : `${pending} sin registro`}</Tag> : null}>
        {title}
      </CardTitle>
      {follow.error && (
        <div className="mt-3">
          <ErrorBox onRetry={() => void follow.reload()}>{follow.error} Esto no significa que no haya nada para hoy.</ErrorBox>
        </div>
      )}
      {!follow.habits && !follow.error && <div className="cuidado-skel mt-3 h-16" aria-hidden="true" />}
      {follow.habits && items.length === 0 && (
        <p className="mt-3 text-care-muted">Nada organizado para registrar hoy. Las indicaciones organizadas como checklist aparecen acá.</p>
      )}
      {items.length > 0 && (
        <ul className="mt-1 divide-y divide-care-line" aria-labelledby="hoy">
          {items.map(({ habit, occasion }) => (
            <OccasionRow key={`${habit.schedule.id}:${occasion.key}`} habit={habit} occasion={occasion} name={habitName(habit, records)} follow={follow} enabled={enabled} big={big} />
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-care-line pt-3">
        <Note>Se cuenta lo que se registra: sin registro no significa que no se hizo.</Note>
        <Link href={`${circleBase(patient)}/habitos`} className="cuidado-btn-ghost text-[0.9375rem]">
          Hábitos y avisos
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  )
}

function Acciones({ items }: { items: { href: string; label: string; icon: typeof BookOpen }[] }) {
  return (
    <nav aria-label="Acciones rápidas" className={`grid gap-2 lg:grid-cols-1 ${items.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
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
  const base = circleBase(patient)
  const hoy = todayKey()
  const prox = (turnos.items ?? []).filter((t) => str(t.data.fecha) >= hoy).length
  const pend = (tramites.items ?? []).filter((t) => !(Array.isArray(t.data.marcas) && (t.data.marcas as string[]).includes(hoy))).length
  const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`
  const rows: [string, typeof Pill, string, ReactNode][] = [
    ["medicacion", Pill, "Medicación", "Lo que toma y cómo"],
    ["indicaciones", ClipboardList, "Indicaciones", "Lo que indicó el médico"],
    ["turnos", CalendarDays, "Turnos y médicos", turnos.items && medicos.items ? `${n(prox, "próximo", "próximos")} · ${n(medicos.items.length, "médico", "médicos")}` : "Turnos y contactos"],
    ["tramites", FlaskConical, "Trámites y estudios", tramites.items ? n(pend, "pendiente", "pendientes") : "Estudios, controles y trámites"],
    ["habitos", BellRing, "Hábitos y avisos", "Registro del día y recordatorios"],
    ["integrantes", Users, "Integrantes", "Quiénes cuidan y quién se ocupa"],
  ]
  return (
    <Card label="secciones">
      <CardTitle id="secciones">{title}</CardTitle>
      <ul className="-mx-2 mt-2">
        {rows.map(([slug, Icon, label, summary]) => (
          <li key={slug}>
            <SectionLink href={`${base}/${slug}`} icon={Icon} title={label} summary={summary} seccion={seccionDe(`${base}/${slug}`)} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** CU-11: una persona cargada por la familia no recibe entregas del hospital; lo indicado se carga acá. */
function SinHospital({ patient, base }: { patient: CarePatientSummary; base: string }) {
  return (
    <Card label="sin-hospital">
      <CardTitle id="sin-hospital" icon={Stethoscope}>
        Lo que indique su médico
      </CardTitle>
      <p className="mt-2 text-care-muted">{firstName(patient.name)} no tiene un hospital vinculado en Bata Gris. Cuando su médico indique algo, cargalo vos en Medicación o en Indicaciones.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={`${base}/medicacion`} className={`cuidado-btn-outline ${btnSm}`}>
          <Pill className="h-5 w-5" aria-hidden="true" />
          Cargar medicación
        </Link>
        <Link href={`${base}/turnos`} className={`cuidado-btn-outline ${btnSm}`}>
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
          Sus médicos y turnos
        </Link>
      </div>
    </Card>
  )
}

/* ── Inicio de una persona del círculo («Hoy», mockup 16) ── */
export function CircleHub({ patient, people, profileName, enabled, onDenied }: { patient: CarePatientSummary; people: People; profileName: string | null; enabled: boolean; onDenied: () => void }) {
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
          <PageHead title={name ? `Hola, ${name}` : "Hola"} sub={others.length ? `Tu espacio · cuidando a ${others.join(" y a ")}` : `Tu espacio · ${lugarDe(patient)}`} />
          {hoy("Lo de hoy", true)}
          <ProximoTurnoCard turnos={turnos.items} id="prox-yo" />
          {medico}
          <Acciones items={[{ href: `${diario}?nueva=1`, label: "Anotar cómo estoy", icon: BookOpen }, { href: "/cuidado/gastos", label: "Mis gastos", icon: Wallet }]} />
          <details className="cuidado-card p-5">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium">
              <List className="h-5 w-5 text-care-purple-ink" aria-hidden="true" />
              Ver todo: medicación, turnos, trámites y más
            </summary>
            {secciones("Todo lo tuyo")}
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
              Persona que cuidás · {lugarDe(patient)}
              {diagnosticosTexto(patient.person) && <span className="block">Diagnósticos: {diagnosticosTexto(patient.person)}</span>}
            </>
          }
        />
        <PersonActions patient={patient} profile={profile} />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0 space-y-5">
            {hoy(`Hoy · ${longDay(todayKey())}`)}
            {medico}
          </div>
          <div className="min-w-0 space-y-5">
            <ProximoTurnoCard turnos={turnos.items} href={`${base}/turnos`} />
            <Acciones
              items={[
                { href: `${diario}?nueva=1`, label: "Nueva observación", icon: BookOpen },
                { href: `${base}/gastos`, label: "Agregar gasto", icon: Wallet },
                { href: `${base}/turnos?nuevo=1`, label: "Agregar turno", icon: CalendarDays },
              ]}
            />
            {secciones(`Todo sobre ${firstName(patient.name)}`)}
          </div>
        </div>
      </ScreenBody>
    </CareAssistanceProvider>
  )
}

/* ── Mi espacio: las personas que cuidás y tu espacio, sin puntaje (CU-09) ── */
function daysAgo(day: string | null, today: string | null) {
  if (!day || !today) return null
  return Math.floor((Date.parse(today + "T12:00:00Z") - Date.parse(day + "T12:00:00Z")) / 86400000)
}
function TuEspacio({ enabled }: { enabled: boolean }) {
  const own = useOwnWellbeing(enabled)
  const last = own?.checkins.map((e) => e.day).sort().at(-1) ?? null
  const ago = daysAgo(last, own?.today ?? null)
  const text = !own ? null : ago === null ? "Todavía no hiciste un check-in. ¿Cómo estás hoy?" : ago === 0 ? "Hoy ya contaste cómo estás." : `Tu último check-in fue hace ${ago} día${ago === 1 ? "" : "s"}. ¿Cómo estás hoy?`
  return (
    <Card label="espacio">
      <CardTitle id="espacio" icon={HeartPulse}>
        Tu espacio
      </CardTitle>
      {text ? <p className="mt-2 text-care-muted">{text}</p> : <div className="cuidado-skel mt-3 h-5 w-2/3" aria-hidden="true" />}
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/cuidado/bienestar" className={`cuidado-btn ${btnSm}`}>
          <HeartPulse className="h-5 w-5" aria-hidden="true" />
          Hacer el check-in
        </Link>
        <Link href="/cuidado/diario" className={`cuidado-btn-outline ${btnSm}`}>
          <BookOpen className="h-5 w-5" aria-hidden="true" />
          Tus notas privadas
        </Link>
      </div>
      <p className="mt-3 text-[0.875rem] text-care-muted">Solo vos ves esto.</p>
    </Card>
  )
}

function PersonaCard({ p, enabled }: { p: CarePerson; enabled: boolean }) {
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
          <span className="block text-care-muted">{turnos.items ? (t ? `Próximo turno ${untilLabel(str(t.data.fecha))}` : "Sin turnos próximos") : "…"}</span>
          <span className="block text-[0.875rem] text-care-muted">{lugarDe(p)}</span>
        </span>
        <ChevronRight className="h-5 w-5 text-care-subtle" aria-hidden="true" />
      </Link>
    </li>
  )
}

function TusTurnos({ enabled }: { enabled: boolean }) {
  const profile = usePersonalProfile(enabled)
  const turnos = useOwnTurnos(profile)
  const t = nextTurno(turnos.items)
  return (
    <Card label="mis-turnos">
      <CardTitle id="mis-turnos" icon={CalendarDays}>
        Tus turnos
      </CardTitle>
      {!turnos.items ? (
        <div className="cuidado-skel mt-3 h-5 w-1/2" aria-hidden="true" />
      ) : t ? (
        <p className="mt-2">
          <span className="font-medium">{str(t.data.medico)}</span> · <span className="num text-care-muted">{capital(longDay(str(t.data.fecha)))}{t.data.hora ? ` · ${str(t.data.hora)}` : ""}</span>
        </p>
      ) : (
        <p className="mt-2 text-care-muted">No cargaste turnos propios.</p>
      )}
      <Link href="/cuidado/turnos" className="cuidado-btn-ghost -ml-3 mt-1 text-[0.9375rem]">
        <Plus className="h-5 w-5" aria-hidden="true" />
        {turnos.items?.length ? "Ver y agregar tus turnos" : "Agregar un turno"}
      </Link>
    </Card>
  )
}

export function YoHub({ people, profileName, enabled }: { people: People; profileName: string | null; enabled: boolean }) {
  const name = profileName ? firstName(profileName) : ""
  const cared = people.familiares
  const others = cared.map((p) => (p.homonym ? `${p.name} (${lugarDe(p)})` : p.name))
  return (
    <ScreenBody wide>
      <PageHead title={name ? `Hola, ${name}` : "Hola"} sub={others.length ? `Tu espacio · cuidando a ${others.join(" y a ")}` : "Tu espacio"} />
      {cared.length ? (
        <section aria-labelledby="cuidas" className="space-y-3">
          <h2 id="cuidas" className="text-[1.0625rem] font-medium">
            Personas que cuidás
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {cared.map((p) => (
              <PersonaCard key={p.circleId} p={p} enabled={enabled} />
            ))}
          </ul>
        </section>
      ) : (
        <Card>
          <div className="space-y-3 text-center">
            <Mascota className="mx-auto h-28 w-auto" />
            <h2 className="text-[1.125rem] font-medium">Todavía no cuidás a nadie en Bata Gris</h2>
            <p className="text-care-muted">Cargá vos a la persona que cuidás, o esperá a que te invite un familiar que ya la cuida o su hospital. Cuando pase, aparece arriba.</p>
            <Link href="/cuidado/agregar" className="cuidado-btn mx-auto">
              <UserPlus className="h-5 w-5" aria-hidden="true" />
              Cargar a la persona que cuidás
            </Link>
          </div>
        </Card>
      )}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <TuEspacio enabled={enabled} />
        <TusTurnos enabled={enabled} />
      </div>
      {!cared.length && <Empty>Tus gastos y tu diario personal están abajo, en la barra.</Empty>}
    </ScreenBody>
  )
}
