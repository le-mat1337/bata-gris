"use client"
import { CalendarDays, CheckCircle2, CircleHelp, FileClock, FlaskConical } from "lucide-react"
import type { CarePerson } from "../proto/people"
import { Mascota } from "../frame/pieces"
import { Card, CardTitle, ErrorBox, Note, PageHead, ScreenBody } from "../sections/ui"
import { habitName, OccasionRow } from "../sections/today"
import { DiaProvider, useDia } from "./datos"
import { Punto, TramiteFila, TurnoFila } from "./filas"

// C1 (minuta UX del 29/10, ADR-037): «Tu día de hoy», la lista para tildar de todas las personas. Lo que quedó sin
// confirmar va primero; la medicación no pasa al día siguiente (una dosis de ayer no se toma hoy).

type People = { yo: CarePerson | null; familiares: CarePerson[] }

export const textoConteo = ({ total, hechas }: { total: number; hechas: number }) =>
  `${total} ${total === 1 ? "cosa" : "cosas"} para hoy · ${hechas} ${hechas === 1 ? "hecha" : "hechas"}`

export function HoyScreen({ people, enabled, onDenied }: { people: People; enabled: boolean; onDenied: () => void }) {
  return (
    <DiaProvider people={people} enabled={enabled} onDenied={onDenied}>
      <Hoy enabled={enabled} />
    </DiaProvider>
  )
}

function Hoy({ enabled }: { enabled: boolean }) {
  const d = useDia()
  const conOcasiones = d.ocasiones.filter((o) => o.lista.length > 0 || o.seguimiento?.follow.error)
  const vacio = !d.cargando && !d.fallo && d.conteo.total === 0 && !conOcasiones.length
  return (
    <ScreenBody>
      <PageHead title="Tu día de hoy" sub={d.cargando ? "Cargando lo de hoy…" : textoConteo(d.conteo)} />
      {d.errores.map((p) => (
        <ErrorBox key={p.id} onRetry={() => d.reintentar(p)}>
          No pudimos consultar los turnos y trámites de {p.nombre}. Esto no significa que no haya nada para hoy.
        </ErrorBox>
      ))}
      {d.perfilError && <ErrorBox onRetry={d.recargarPerfil}>No pudimos consultar tus turnos. Esto no significa que no tengas.</ErrorBox>}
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
            <p className="text-[1.125rem] font-medium">Hoy no tenés nada para tildar.</p>
            <p className="text-care-muted">Los turnos, trámites y la medicación con seguimiento de las personas que cuidás aparecen acá el día que toca.</p>
          </div>
        </Card>
      )}
      {!d.cargando && d.sinConfirmar.length > 0 && (
        <Card label="hoy-sin-confirmar">
          <CardTitle id="hoy-sin-confirmar" icon={CircleHelp}>
            Quedaron sin confirmar
          </CardTitle>
          <p className="mt-1 text-[0.9375rem] text-care-muted">Turnos de los últimos días: ¿se realizaron?</p>
          <ul className="mt-1 divide-y divide-care-line">
            {d.sinConfirmar.map((f) => (
              <TurnoFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} modo="sinConfirmar" />
            ))}
          </ul>
        </Card>
      )}
      {conOcasiones.length > 0 && (
        <Card label="hoy-medicacion">
          <CardTitle id="hoy-medicacion" icon={CheckCircle2}>
            Medicación y hábitos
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
                    <ErrorBox onRetry={() => void seguimiento.follow.reload()}>{seguimiento.follow.error} Esto no significa que no haya nada para hoy.</ErrorBox>
                  </div>
                )}
                {seguimiento && lista.length > 0 && (
                  <ul className="divide-y divide-care-line">
                    {lista.map(({ habit, occasion }) => (
                      <OccasionRow key={`${habit.schedule.id}:${occasion.key}`} habit={habit} occasion={occasion} name={habitName(habit, seguimiento.records)} follow={seguimiento.follow} enabled={enabled} />
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <div className="mt-2 border-t border-care-line pt-3">
            <Note>Se cuenta lo que se registra: sin registro no significa que no se hizo. Lo de ayer no pasa a hoy.</Note>
          </div>
        </Card>
      )}
      {!d.cargando && d.turnosHoy.length > 0 && (
        <Card label="hoy-turnos">
          <CardTitle id="hoy-turnos" icon={CalendarDays}>
            Turnos de hoy
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {d.turnosHoy.map((f, i) => (
              <TurnoFila key={f.item?.id ?? `propio-${i}`} f={f} hoy={d.hoy} escribir={d.escribir} modo="hoy" />
            ))}
          </ul>
        </Card>
      )}
      {!d.cargando && d.vence.length > 0 && (
        <Card label="hoy-vence">
          <CardTitle id="hoy-vence" icon={FileClock}>
            Vence pronto
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {d.vence.map((f) => (
              <TramiteFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} faltan={f.faltan} hechoHoy={f.hechoHoy} />
            ))}
          </ul>
        </Card>
      )}
      {!d.cargando && d.pendientes.length > 0 && (
        <Card label="hoy-pendientes">
          <CardTitle id="hoy-pendientes" icon={FlaskConical}>
            Trámites pendientes
          </CardTitle>
          <ul className="mt-1 divide-y divide-care-line">
            {d.pendientes.map((f) => (
              <TramiteFila key={f.item?.id} f={f} hoy={d.hoy} escribir={d.escribir} faltan={null} hechoHoy={f.hechoHoy} />
            ))}
          </ul>
        </Card>
      )}
    </ScreenBody>
  )
}
