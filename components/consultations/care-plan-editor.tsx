"use client"
import type { MedicalResult } from "@/lib/schemas/medical-result"
import { SpecialtyCombobox } from "./specialty-combobox"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import type { CarePlan } from "@/lib/schemas/care-plan"

export function CarePlanEditor({
  value,
  onChange,
  suggested,
}: {
  value: MedicalResult
  onChange: (value: MedicalResult) => void
  suggested: boolean
}) {
  const plan = value.carePlan!
  const update = (patch: Partial<CarePlan>) => onChange({ ...value, carePlan: { ...plan, ...patch } })
  const note = value.seguimiento.estado === "informado" ? value.seguimiento.valor : ""
  return (
    <div className="space-y-4">
      <section className="rounded-lg border">
        <h3 className="rounded-t-lg bg-blue-50 p-4 text-lg font-semibold">Seguimiento</h3>
        <div className="space-y-4 p-4">
          <fieldset>
            <legend className="mb-2 font-medium">¿Requiere seguimiento?</legend>
            <div className="flex flex-wrap gap-2">
              {[
                [true, "Sí"],
                [false, "No"],
                [null, "Pendiente"],
              ].map(([choice, label]) => (
                <Button
                  key={String(label)}
                  type="button"
                  variant={plan.followUpRequired === choice ? "secondary" : "outline"}
                  aria-pressed={plan.followUpRequired === choice}
                  onClick={() => update({ followUpRequired: choice as boolean | null })}
                >
                  {label as string}
                </Button>
              ))}
            </div>
          </fieldset>
          {plan.followUpRequired && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Fecha prevista
                <Input
                  type="date"
                  value={plan.followUpDate || ""}
                  onChange={(e) => update({ followUpDate: e.target.value || null })}
                />
                <span className="mt-2 block text-xs font-normal text-muted-foreground">
                  Esta fecha no reserva un turno.
                </span>
              </label>
              <label className="text-sm font-medium">
                Nota de seguimiento
                <Textarea
                  aria-label="Nota de seguimiento"
                  maxLength={20000}
                  value={note}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      seguimiento: e.target.value
                        ? { estado: "informado", valor: e.target.value }
                        : { estado: "no_informado" },
                    })
                  }
                />
              </label>
            </div>
          )}
          {!plan.followUpRequired && note && <p className="text-sm">Nota conservada: {note}</p>}
        </div>
      </section>
      <section className="rounded-lg border">
        <h3 className="rounded-t-lg bg-violet-50 p-4 text-lg font-semibold">
          Derivación · Decisión del médico
        </h3>
        <div className="space-y-4 p-4">
          {suggested && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm">
              <p>Sugerencia de IA: considerar derivación según la clasificación orientativa.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => update({ referralDecision: "accepted" })}
                >
                  Aceptar sugerencia
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => update({ referralDecision: "dismissed" })}
                >
                  Descartar sugerencia
                </Button>
              </div>
            </div>
          )}
          <fieldset>
            <legend className="mb-2 font-medium">¿Indicás una derivación?</legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["accepted", "Sí"],
                  ["not_applicable", "No"],
                  ["pending", "Pendiente"],
                ] as const
              ).map(([choice, label]) => (
                <Button
                  key={choice}
                  type="button"
                  variant={plan.referralDecision === choice ? "secondary" : "outline"}
                  aria-pressed={plan.referralDecision === choice}
                  onClick={() => update({ referralDecision: choice })}
                >
                  {label}
                </Button>
              ))}
            </div>
            {plan.referralDecision === "dismissed" && (
              <p className="mt-2 text-sm">Sugerencia de IA descartada explícitamente.</p>
            )}
          </fieldset>
          {plan.referralDecision === "accepted" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-medium">Especialidad</p>
                <SpecialtyCombobox
                  value={plan.referralSpecialty}
                  onChange={(referralSpecialty) => update({ referralSpecialty })}
                />
              </div>
              <label className="text-sm font-medium">
                Motivo / nota médica
                <Textarea
                  aria-label="Motivo / nota médica"
                  value={plan.referralNote}
                  maxLength={2000}
                  onChange={(e) => update({ referralNote: e.target.value })}
                />
              </label>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
