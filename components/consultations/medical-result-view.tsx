import type { MedicalResult } from "@/lib/schemas/medical-result"
import Link from "next/link"
import { calendarLabel } from "@/lib/home/dates"
export function MedicalResultView({ result }: { result: MedicalResult }) {
  const fields = {
    motivo: "Motivo de consulta",
    antecedentes: "Antecedentes mencionados",
    hallazgos: "Síntomas y hallazgos",
    indicaciones: "Indicaciones médicas",
    pautasAlarma: "Pautas de alarma",
    seguimiento: "Nota de seguimiento",
  } as const
  const plan = result.carePlan
  return (
    <div className="space-y-4">
      {result.observaciones.length > 0 && (
        <section className="rounded-lg border bg-white p-4">
          <h3 className="font-semibold">Evolución registrada</h3>
          {result.observaciones.map((observation) => (
            <div key={observation.id} className="mt-3">
              <p className="text-sm font-medium">
                {observation.evolucion === "nuevo"
                  ? "Declarada en esta consulta"
                  : observation.evolucion === "persistente"
                    ? "Hallazgo previo persistente"
                    : "Hallazgo previo resuelto"}
              </p>
              <p className="whitespace-pre-wrap break-words">{observation.texto}</p>
              {observation.referenciaConsulta && (
                <Link
                  className="text-sm text-primary underline"
                  href={`/consultations/${observation.referenciaConsulta}`}
                >
                  Ver consulta de origen
                </Link>
              )}
            </div>
          ))}
        </section>
      )}
      <section className="rounded-xl border bg-white">
        <h2 className="rounded-t-xl bg-blue-50 p-4 text-xl font-semibold">Resultado médico</h2>
        <div className="divide-y px-5">
          {Object.entries(fields).map(([key, label]) => {
            const field = result[key as keyof typeof fields]
            return (
              <div key={key} className="py-4">
                <h3 className="font-semibold">{label}</h3>
                <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                  {field.estado === "informado"
                    ? field.valor
                    : field.estado === "negado_explicitamente"
                      ? "Negado explícitamente"
                      : "No informado"}
                </p>
              </div>
            )
          })}
          <div className="py-4">
            <h3 className="font-semibold">Diagnósticos registrados</h3>
            {!result.diagnosticos.length && (
              <p className="mt-1 text-muted-foreground">Sin diagnósticos médicos registrados.</p>
            )}
            {result.diagnosticos.map((d) => (
              <div key={d.id} className="mt-2">
                <span>{d.descripcion}</span>
                <span
                  className={`ml-2 rounded-full px-3 py-1 text-xs ${d.estado === "confirmado" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}
                >
                  {d.estado === "confirmado"
                    ? "Confirmado"
                    : d.estado === "provisional"
                      ? "Provisional"
                      : "Descartado"}
                </span>
                {d.codificacion && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {d.codificacion.sistema} {d.codificacion.codigo} ·{" "}
                    {d.codificacion.estado === "verificado"
                      ? "Verificado"
                      : d.codificacion.estado === "invalido"
                        ? "Código inválido"
                        : "Sin verificación"}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="py-4">
            <h3 className="font-semibold">Clasificación final</h3>
            <p>
              {result.triage.origen === "sin_clasificacion" ? "Sin clasificación" : result.triage.nivel} ·{" "}
              {result.triage.origen === "ia_aceptada"
                ? "Propuesta IA confirmada por el médico"
                : "Decisión médica"}
            </p>
            <p className="whitespace-pre-wrap text-muted-foreground">{result.triage.fundamento}</p>
          </div>
        </div>
      </section>
      {plan && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-lg border bg-white">
            <h3 className="bg-blue-50 p-4 font-semibold">Seguimiento previsto</h3>
            <div className="p-4">
              <p>
                {plan.followUpRequired
                  ? plan.followUpDate
                    ? calendarLabel(plan.followUpDate)
                    : "Fecha pendiente"
                  : "No requiere seguimiento"}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">La fecha prevista no constituye un turno.</p>
            </div>
          </section>
          <section className="rounded-lg border bg-white">
            <h3 className="bg-violet-50 p-4 font-semibold">Derivación</h3>
            <div className="p-4">
              <p>
                {plan.referralDecision === "accepted"
                  ? plan.referralSpecialty
                  : plan.referralDecision === "dismissed"
                    ? "Sugerencia descartada"
                    : "No indicada"}
              </p>
              {plan.referralDecision === "accepted" && (
                <p className="whitespace-pre-wrap text-muted-foreground">{plan.referralNote}</p>
              )}
              <p className="mt-2 text-xs text-muted-foreground">Decisión del médico.</p>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
