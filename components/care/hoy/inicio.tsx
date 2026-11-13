"use client"
import Link from "next/link"
import { CalendarDays, CheckCircle2, ChevronRight, FileClock, FileText, Plus, UserPlus } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { fechaLarga } from "@/lib/care/hoy"
import { firstName, type CarePerson } from "../proto/people"
import { Mascota } from "../frame/pieces"
import { InstallHomeHint } from "../install-card"
import { Card, CardTitle, ErrorBox, PageHead, ScreenBody, btnSm } from "../sections/ui"
import { PersonaCard, TuEspacio } from "../sections/hub"
import { DiaProvider, useDia } from "./datos"
import { Punto, TramiteFila, TurnoFila } from "./filas"
import { textoConteo } from "./pantalla"

// C1 (minuta UX del 29/10, ADR-037): inicio de la cuidadora con lo urgente primero, de todas las personas juntas. Lo
// de la familia va en azul y lo de ella («Cómo estás vos») en violeta. Si no hay nada urgente, una sola tarjeta
// tranquila en lugar de bloques vacíos.

type People = { yo: CarePerson | null; familiares: CarePerson[] }
const MAX = 5
// Ids de las tarjetas (aria-labelledby).
const ID = { tranquilo: "inicio-tranquilo", dia: "inicio-dia", vence: "inicio-vence", turnos: "inicio-turnos", resumenes: "inicio-resumenes" }

export function InicioCuidadora({ people, profileName, enabled, onDenied }: { people: People; profileName: string | null; enabled: boolean; onDenied: () => void }) {
  return (
    <DiaProvider people={people} enabled={enabled} onDenied={onDenied}>
      <Inicio people={people} profileName={profileName} enabled={enabled} />
    </DiaProvider>
  )
}

function TusTurnosLink({ hay }: { hay: boolean }) {
  const t = useTranslations("careToday.home")
  return (
    <Link href="/cuidado/turnos" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
      <Plus className="h-5 w-5" aria-hidden="true" />
      {hay ? t("ownAppointments") : t("addOwnAppointment")}
    </Link>
  )
}

function Inicio({ people, profileName, enabled }: { people: People; profileName: string | null; enabled: boolean }) {
  const t = useTranslations("careToday")
  const locale = useLocale()
  const d = useDia()
  const name = profileName ? firstName(profileName) : ""
  const cared = people.familiares
  const tranquilo = d.personas.length > 0 && !d.cargando && !d.fallo && d.conteo.total === 0 && !d.vence.length && !d.proximos.length
  const propios = d.proximos.some((f) => !f.item)
  return (
    <ScreenBody wide>
      <PageHead title={name ? t("home.helloNamed", { name }) : t("home.hello")} sub={fechaLarga(d.hoy, t, locale)} />
      {d.errores.map((p) => (
        <ErrorBox key={p.id} onRetry={() => d.reintentar(p)}>
          {t("home.itemsError", { name: p.nombre })}
        </ErrorBox>
      ))}
      {d.sinSeguimiento.map(({ persona, seguimiento }) => (
        <ErrorBox key={`seg-${persona.id}`} onRetry={() => void seguimiento?.follow.reload()}>
          {t("home.followError", { name: persona.nombre })}
        </ErrorBox>
      ))}
      {d.perfilError && <ErrorBox onRetry={d.recargarPerfil}>{t("home.ownError")}</ErrorBox>}
      {!cared.length && !people.yo ? (
        <Card>
          <div className="space-y-3 text-center">
            <Mascota className="mx-auto h-28 w-auto" />
            <h2 className="text-[1.125rem] font-medium">{t("home.emptyTitle")}</h2>
            <p className="text-care-muted">{t("home.emptyBody")}</p>
            <Link href="/cuidado/agregar" className="cuidado-btn mx-auto">
              <UserPlus className="h-5 w-5" aria-hidden="true" />
              {t("home.emptyAction")}
            </Link>
          </div>
        </Card>
      ) : tranquilo ? (
        <Card label={ID.tranquilo} tono="azul">
          <div className="flex flex-wrap items-center gap-4">
            <Mascota className="h-24 w-auto" />
            <div className="min-w-0 flex-1 space-y-1">
              <h2 id={ID.tranquilo} className="text-[1.125rem] font-medium">
                {t("home.calmTitle")}
              </h2>
              <p className="text-care-muted">{t("home.calmBody")}</p>
              <TusTurnosLink hay={false} />
            </div>
          </div>
        </Card>
      ) : (
        <>
          <Card label={ID.dia} tono="azul">
            <CardTitle id={ID.dia} icon={CheckCircle2}>
              {t("home.dayTitle")}
            </CardTitle>
            {d.cargando ? (
              <div className="cuidado-skel mt-3 h-5 w-1/2" aria-hidden="true" />
            ) : (
              <p className="mt-2 text-[1.125rem]">{d.fallo ? t("home.countFailed") : d.conteo.total ? textoConteo(d.conteo, t) : t("home.nothingToCheck")}</p>
            )}
            <Link href="/cuidado/hoy" className={`cuidado-btn mt-3 ${btnSm}`}>
              {t("home.seeDay")}
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </Card>
          {d.vence.length > 0 && (
            <Card label={ID.vence} tono="azul">
              <CardTitle id={ID.vence} icon={FileClock}>
                {t("home.dueTitle")}
              </CardTitle>
              <ul className="mt-1 divide-y divide-care-line">
                {d.vence.slice(0, MAX).map((f) => (
                  <TramiteFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} faltan={f.faltan} hechoHoy={f.hechoHoy} conAccion={false} href={`/cuidado/${f.persona.id}/tramites`} />
                ))}
              </ul>
              {d.vence.length > MAX && <p className="mt-2 text-[0.9375rem] text-care-muted">{t("home.dueMore", { count: d.vence.length - MAX })}</p>}
            </Card>
          )}
          {d.proximos.length > 0 && (
            <Card label={ID.turnos} tono="azul">
              <CardTitle id={ID.turnos} icon={CalendarDays}>
                {t("home.upcomingTitle")}
              </CardTitle>
              <ul className="mt-1 divide-y divide-care-line">
                {d.proximos.slice(0, MAX).map((f, i) => (
                  <TurnoFila key={f.item?.id ?? `propio-${i}`} f={f} hoy={d.hoy} escribir={d.escribir} modo="proximo" href={f.item ? `/cuidado/${f.persona.id}/turnos` : "/cuidado/turnos"} />
                ))}
              </ul>
              {d.proximos.length > MAX && <p className="mt-2 text-[0.9375rem] text-care-muted">{t("home.upcomingMore", { count: d.proximos.length - MAX })}</p>}
              <TusTurnosLink hay={propios} />
            </Card>
          )}
          {!d.proximos.length && !d.cargando && (
            <div>
              <TusTurnosLink hay={false} />
            </div>
          )}
        </>
      )}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <TuEspacio enabled={enabled} />
        {cared.length > 0 && (
          <Card label={ID.resumenes} tono="azul">
            <CardTitle id={ID.resumenes} icon={FileText}>
              {t("home.summariesTitle")}
            </CardTitle>
            <ul className="-mx-2 mt-1">
              {d.personas
                .filter((p) => p.person && p.person.role !== "patient")
                .map((p) => (
                  <li key={p.id}>
                    <Link href={`/cuidado/${p.id}/diario/resumen`} className="cuidado-nav-item flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-care-bg2">
                      <Punto tono={p.tono} />
                      <span className="min-w-0 flex-1">{t("home.summaryFor", { name: p.nombre })}</span>
                      <span className="text-[0.9375rem] text-care-muted" aria-hidden="true">
                        {t("home.view")}
                      </span>
                      <ChevronRight className="h-5 w-5 text-care-subtle" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
            </ul>
          </Card>
        )}
      </div>
      {cared.length > 0 && (
        <section aria-labelledby="cuidas" className="space-y-3">
          <h2 id="cuidas" className="text-[1.0625rem] font-medium">
            {t("home.caredTitle")}
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {cared.map((p) => (
              <PersonaCard key={p.circleId} p={p} enabled={enabled} />
            ))}
          </ul>
        </section>
      )}
      <InstallHomeHint />
    </ScreenBody>
  )
}
