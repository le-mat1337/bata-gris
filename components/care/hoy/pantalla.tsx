"use client"
import { CalendarDays, CheckCircle2, CircleHelp, FileClock, FlaskConical } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import type { InstructionsT } from "@/lib/care/instructions"
import type { CarePerson } from "../proto/people"
import { Mascota } from "../frame/pieces"
import { CareReader } from "../care-reader"
import { cuandoTurno, etiquetaVence, horaTexto } from "@/lib/care/hoy"
import { Card, CardTitle, ErrorBox, Note, PageHead, ScreenBody } from "../sections/ui"
import { habitName, OccasionRow, slotLabel } from "../sections/today"
import { DiaProvider, useDia } from "./datos"
import { EnlaceAvisos } from "../avisos/avisos-para-vos"
import { Punto, queTurno, TramiteFila, TurnoFila } from "./filas"

// C1 (minuta UX del 29/10, ADR-037): «Tu día de hoy», la lista para tildar de todas las personas. Lo que quedó sin
// confirmar va primero; la medicación no pasa al día siguiente (una dosis de ayer no se toma hoy).

type People = { yo: CarePerson | null; familiares: CarePerson[] }
type T = Translator<"careToday">
// Rótulos de las ocasiones y nombres de los hábitos, como en «Hábitos» y el seguimiento.
type Labels = { ti: InstructionsT; td: Translator<"careDeliveries"> }
// Ids de las tarjetas (aria-labelledby).
const ID = { sinConfirmar: "hoy-sin-confirmar", medicacion: "hoy-medicacion", turnos: "hoy-turnos", vence: "hoy-vence", pendientes: "hoy-pendientes" }

/** «N cosas para hoy · M hechas». */
export const textoConteo = ({ total, hechas }: { total: number; hechas: number }, t: T) => t("count", { total, done: hechas })

export function HoyScreen({ people, enabled, onDenied }: { people: People; enabled: boolean; onDenied: () => void }) {
  return (
    <DiaProvider people={people} enabled={enabled} onDenied={onDenied}>
      <Hoy enabled={enabled} />
    </DiaProvider>
  )
}

const str = (v: unknown) => (typeof v === "string" ? v : "")
/** Lo que se lee con «Escuchar mi día»: el conteo y cada grupo con sus filas, en el orden de la pantalla. */
function lecturaDelDia(d: ReturnType<typeof useDia>, t: T, locale: AppLocale, { ti, td }: Labels) {
  // Revisión final: con una persona sin consultar, nunca «nada para tildar»; primero se avisa que puede faltar algo.
  const aviso = d.fallo ? [t("day.incomplete")] : []
  if (!d.conteo.total && !d.fallo) return [{ title: t("day.title"), lines: [t("day.nothing")] }]
  const grupos = [
    { title: t("day.unconfirmedTitle"), lines: d.sinConfirmar.map((f) => t("day.line", { what: queTurno(f, locale), who: f.persona.nombre, when: cuandoTurno(str(f.data.fecha), str(f.data.hora) || null, d.hoy, t, locale) })) },
    { title: t("day.medicationTitle"), lines: d.ocasiones.flatMap((o) => o.lista.map(({ habit, occasion }) => t("day.line", { what: o.seguimiento ? habitName(habit, o.seguimiento.records, ti, td) : "", who: o.persona.nombre, when: slotLabel(occasion.label, t, ti) }))) },
    { title: t("day.todayAppointments"), lines: d.turnosHoy.map((f) => (f.data.hora ? t("day.lineAt", { what: queTurno(f, locale), who: f.persona.nombre, time: horaTexto(locale, str(f.data.hora), false) }) : t("day.lineShort", { what: queTurno(f, locale), who: f.persona.nombre }))) },
    { title: t("day.dueSoon"), lines: d.vence.map((f) => t("day.line", { what: str(f.data.nombre), who: f.persona.nombre, when: etiquetaVence(f.faltan, t) })) },
    { title: t("day.pendingPaperwork"), lines: d.pendientes.map((f) => t("day.lineShort", { what: str(f.data.nombre), who: f.persona.nombre })) },
  ].filter((g) => g.lines.length)
  // Una sola sección: el lector lee una por vez, y «Escuchar mi día» tiene que leer todo seguido.
  return [{ title: t("day.title"), lines: [...aviso, `${textoConteo(d.conteo, t)}.`, ...grupos.flatMap((g) => [`${g.title}.`, ...g.lines])] }]
}

function Hoy({ enabled }: { enabled: boolean }) {
  const t = useTranslations("careToday")
  const ti = useTranslations("careInstructions")
  const td = useTranslations("careDeliveries")
  const locale = useLocale()
  const d = useDia()
  const conOcasiones = d.ocasiones.filter((o) => o.lista.length > 0 || o.seguimiento?.follow.error)
  const vacio = !d.cargando && !d.fallo && d.conteo.total === 0 && !conOcasiones.length
  return (
    <ScreenBody>
      <PageHead title={t("day.title")} sub={d.cargando ? t("day.loading") : textoConteo(d.conteo, t)} />
      {/* C3 (ADR-039): la lista del día en voz alta, con la voz del dispositivo (sin IA). */}
      {!d.cargando && <CareReader label={t("day.listen")} sections={lecturaDelDia(d, t, locale, { ti, td })} />}
      {d.errores.map((p) => (
        <ErrorBox key={p.id} onRetry={() => d.reintentar(p)}>
          {t("home.itemsErrorToday", { name: p.nombre })}
        </ErrorBox>
      ))}
      {d.perfilError && <ErrorBox onRetry={d.recargarPerfil}>{t("home.ownError")}</ErrorBox>}
      {d.cargando && (
        <div className="cuidado-card space-y-3 p-5" aria-hidden="true">
          <div className="cuidado-skel h-4 w-1/3" />
          <div className="cuidado-skel h-5 w-3/4" />
          <div className="cuidado-skel h-5 w-2/3" />
        </div>
      )}
      {vacio && (
        <Card>
          <div className="space-y-3 text-center">
            <Mascota className="mx-auto h-28 w-auto" />
            <p className="text-[1.125rem] font-medium">{t("day.nothing")}</p>
            <p className="text-care-muted">{t("day.emptyBody")}</p>
          </div>
        </Card>
      )}
      {!d.cargando && d.sinConfirmar.length > 0 && (
        <Card label={ID.sinConfirmar}>
          <CardTitle id={ID.sinConfirmar} icon={CircleHelp}>
            {t("day.unconfirmedTitle")}
          </CardTitle>
          <p className="mt-1 text-[0.9375rem] text-care-muted">{t("day.unconfirmedSub")}</p>
          <ul className="mt-1 divide-y divide-care-line">
            {d.sinConfirmar.map((f) => (
              <TurnoFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} modo="sinConfirmar" />
            ))}
          </ul>
        </Card>
      )}
      {conOcasiones.length > 0 && (
        <Card label={ID.medicacion}>
          <CardTitle id={ID.medicacion} icon={CheckCircle2}>
            {t("day.medicationTitle")}
          </CardTitle>
          <div className="mt-2 space-y-4">
            {conOcasiones.map(({ persona, seguimiento, lista }) => (
              <div key={persona.id}>
                <h3 className="flex items-center gap-2 font-medium">
                  <Punto tono={persona.tono} />
                  <span>{persona.nombre}</span>
                </h3>
                {seguimiento?.follow.error && (
                  <div className="mt-2">
                    <ErrorBox onRetry={() => void seguimiento.follow.reload()}>{seguimiento.follow.error} {t("day.notNothing")}</ErrorBox>
                  </div>
                )}
                {seguimiento && lista.length > 0 && (
                  <ul className="divide-y divide-care-line">
                    {lista.map(({ habit, occasion }) => (
                      <OccasionRow key={`${habit.schedule.id}:${occasion.key}`} habit={habit} occasion={occasion} name={habitName(habit, seguimiento.records, ti, td)} follow={seguimiento.follow} enabled={enabled} />
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <div className="mt-2 border-t border-care-line pt-3">
            <Note>{t("day.countNote")}</Note>
          </div>
        </Card>
      )}
      {!d.cargando && d.turnosHoy.length > 0 && (
        <Card label={ID.turnos}>
          <CardTitle id={ID.turnos} icon={CalendarDays}>
            {t("day.todayAppointments")}
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {d.turnosHoy.map((f, i) => (
              <TurnoFila key={f.item?.id ?? `propio-${i}`} f={f} hoy={d.hoy} escribir={d.escribir} modo="hoy" />
            ))}
          </ul>
        </Card>
      )}
      {!d.cargando && d.vence.length > 0 && (
        <Card label={ID.vence}>
          <CardTitle id={ID.vence} icon={FileClock}>
            {t("day.dueSoon")}
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {d.vence.map((f) => (
              <TramiteFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} faltan={f.faltan} hechoHoy={f.hechoHoy} />
            ))}
          </ul>
        </Card>
      )}
      {!d.cargando && d.pendientes.length > 0 && (
        <Card label={ID.pendientes}>
          <CardTitle id={ID.pendientes} icon={FlaskConical}>
            {t("day.pendingPaperwork")}
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {d.pendientes.map((f) => (
              <TramiteFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} faltan={null} hechoHoy={f.hechoHoy} />
            ))}
          </ul>
        </Card>
      )}
      {!d.cargando && <EnlaceAvisos>{t("day.remindMe")}</EnlaceAvisos>}
    </ScreenBody>
  )
}
