"use client"
import Link from "next/link"
import { CalendarDays, CheckCircle2, ChevronRight, FileClock, FileText, Plus, UserPlus } from "lucide-react"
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

export function InicioCuidadora({ people, profileName, enabled, onDenied }: { people: People; profileName: string | null; enabled: boolean; onDenied: () => void }) {
  return (
    <DiaProvider people={people} enabled={enabled} onDenied={onDenied}>
      <Inicio people={people} profileName={profileName} enabled={enabled} />
    </DiaProvider>
  )
}

const TusTurnosLink = ({ hay }: { hay: boolean }) => (
  <Link href="/cuidado/turnos" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
    <Plus className="h-5 w-5" aria-hidden="true" />
    {hay ? "Tus turnos" : "Agregar un turno tuyo"}
  </Link>
)

function Inicio({ people, profileName, enabled }: { people: People; profileName: string | null; enabled: boolean }) {
  const d = useDia()
  const name = profileName ? firstName(profileName) : ""
  const cared = people.familiares
  const tranquilo = d.personas.length > 0 && !d.cargando && !d.fallo && d.conteo.total === 0 && !d.vence.length && !d.proximos.length
  const propios = d.proximos.some((f) => !f.item)
  return (
    <ScreenBody wide>
      <PageHead title={name ? `Hola, ${name}` : "Hola"} sub={fechaLarga(d.hoy)} />
      {d.errores.map((p) => (
        <ErrorBox key={p.id} onRetry={() => d.reintentar(p)}>
          No pudimos consultar los turnos y trámites de {p.nombre}. Esto no significa que no haya nada urgente.
        </ErrorBox>
      ))}
      {d.sinSeguimiento.map(({ persona, seguimiento }) => (
        <ErrorBox key={`seg-${persona.id}`} onRetry={() => void seguimiento?.follow.reload()}>
          No pudimos consultar la medicación y los hábitos de {persona.nombre}. Esto no significa que no haya nada para hoy.
        </ErrorBox>
      ))}
      {d.perfilError && <ErrorBox onRetry={d.recargarPerfil}>No pudimos consultar tus turnos. Esto no significa que no tengas.</ErrorBox>}
      {!cared.length && !people.yo ? (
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
      ) : tranquilo ? (
        <Card label="inicio-tranquilo" tono="azul">
          <div className="flex flex-wrap items-center gap-4">
            <Mascota className="h-24 w-auto" />
            <div className="min-w-0 flex-1 space-y-1">
              <h2 id="inicio-tranquilo" className="text-[1.125rem] font-medium">
                Todo tranquilo por ahora
              </h2>
              <p className="text-care-muted">No hay nada para hoy, nada que venza ni turnos en los próximos 7 días.</p>
              <TusTurnosLink hay={false} />
            </div>
          </div>
        </Card>
      ) : (
        <>
          <Card label="inicio-dia" tono="azul">
            <CardTitle id="inicio-dia" icon={CheckCircle2}>
              Tu día de hoy
            </CardTitle>
            {d.cargando ? (
              <div className="cuidado-skel mt-3 h-5 w-1/2" aria-hidden="true" />
            ) : (
              <p className="mt-2 text-[1.125rem]">{d.fallo ? "No pudimos contar todo lo de hoy." : d.conteo.total ? textoConteo(d.conteo) : "Nada para tildar hoy."}</p>
            )}
            <Link href="/cuidado/hoy" className={`cuidado-btn mt-3 ${btnSm}`}>
              Ver tu día
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </Card>
          {d.vence.length > 0 && (
            <Card label="inicio-vence" tono="azul">
              <CardTitle id="inicio-vence" icon={FileClock}>
                Por vencer
              </CardTitle>
              <ul className="mt-1 divide-y divide-care-line">
                {d.vence.slice(0, MAX).map((f) => (
                  <TramiteFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} faltan={f.faltan} hechoHoy={f.hechoHoy} conAccion={false} href={`/cuidado/${f.persona.id}/tramites`} />
                ))}
              </ul>
              {d.vence.length > MAX && <p className="mt-2 text-[0.9375rem] text-care-muted">Y {d.vence.length - MAX} más en «Tu día de hoy».</p>}
            </Card>
          )}
          {d.proximos.length > 0 && (
            <Card label="inicio-turnos" tono="azul">
              <CardTitle id="inicio-turnos" icon={CalendarDays}>
                Turnos próximos
              </CardTitle>
              <ul className="mt-1 divide-y divide-care-line">
                {d.proximos.slice(0, MAX).map((f, i) => (
                  <TurnoFila key={f.item?.id ?? `propio-${i}`} f={f} hoy={d.hoy} escribir={d.escribir} modo="proximo" href={f.item ? `/cuidado/${f.persona.id}/turnos` : "/cuidado/turnos"} />
                ))}
              </ul>
              {d.proximos.length > MAX && <p className="mt-2 text-[0.9375rem] text-care-muted">Y {d.proximos.length - MAX} más en los próximos 7 días.</p>}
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
          <Card label="inicio-resumenes" tono="azul">
            <CardTitle id="inicio-resumenes" icon={FileText}>
              Resúmenes para la consulta
            </CardTitle>
            <ul className="-mx-2 mt-1">
              {d.personas
                .filter((p) => p.person && p.person.role !== "patient")
                .map((p) => (
                  <li key={p.id}>
                    <Link href={`/cuidado/${p.id}/diario/resumen`} className="cuidado-nav-item flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-care-bg2">
                      <Punto tono={p.tono} />
                      <span className="min-w-0 flex-1">Resumen para la consulta de {p.nombre}</span>
                      <span className="text-[0.9375rem] text-care-muted" aria-hidden="true">
                        Ver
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
            Personas que cuidás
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
