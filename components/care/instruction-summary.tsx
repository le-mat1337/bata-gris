import {
  frequencies,
  missingInformation,
  regimen,
  type InstructionContent,
  type InstructionRevision,
} from "@/lib/care/instructions"
import { instructionSpeech } from "@/lib/care/assistance-presentation"
import { deliveryLabels } from "@/lib/care/deliveries"
import { ProfessionalSource } from "./professional-source"
import { CareReader } from "./care-reader"

export const stateLabels = {
  active: "Vigente",
  suspended: "Suspensión informada",
  archived: "Archivado",
}
export const actionLabels = {
  create: "Carga inicial",
  correct: "Corrección",
  suspend: "Suspensión informada",
  resume: "Reanudación informada",
  archive: "Archivo",
}
export const calendar = (v: string | null) =>
  v ? v.split("-").reverse().join("/") : "No informada"
export const timestamp = (v: string) =>
  new Date(v).toLocaleString("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  })
export const instructionTitle = (c: InstructionContent) =>
  c.medication?.name ?? "Indicación general"
// For selectors: several general indications must be told apart by their received text (HAL-C07).
export function instructionLabel(c: InstructionContent, professional?: InstructionRevision["professionalSource"]) {
  const text = c.receivedText?.trim().replace(/\s+/g, " ")
  const short = text ? (text.length > 40 ? `${text.slice(0, 40)}…` : text) : null
  if (professional) return short ? `${deliveryLabels[professional.field]}: ${short}` : deliveryLabels[professional.field]
  return c.medication?.name ?? short ?? "Indicación general"
}
export function InstructionSummary({
  content,
  revision,
}: {
  content: InstructionContent
  revision?: InstructionRevision
}) {
  const m = content.medication,
    missing = missingInformation(content)
  return (
    <div className="care-instruction-summary">
      <h4>{instructionTitle(content)}</h4>
      {revision?.professionalSource && <ProfessionalSource revision={revision}/>}
      <CareReader label="Escuchar indicación y faltantes" sections={instructionSpeech(content)} />
      {m && <p className="care-regimen">{regimen(content)}</p>}
      <dl>
        <div>
          <dt>Texto recibido</dt>
          <dd className="care-literal">{content.receivedText || "No informado"}</dd>
        </div>
        {m && (
          <>
            <div>
              <dt>Dosis/cantidad · unidad</dt>
              <dd>
                {m.dose || "No informada"} · {m.unit || "No informada"}
              </dd>
            </div>
            <div>
              <dt>Frecuencia</dt>
              <dd>
                {m.frequency === "custom"
                  ? m.customFrequency
                  : m.frequency
                    ? frequencies[m.frequency]
                    : "No informada"}
              </dd>
            </div>
            <div>
              <dt>Momento o condiciones</dt>
              <dd>{m.moment || "No informado"}</dd>
            </div>
            <div>
              <dt>Inicio · fin</dt>
              <dd>
                {calendar(m.startDate)} · {calendar(m.endDate)}
              </dd>
            </div>
            <div>
              <dt>Duración</dt>
              <dd>
                {m.durationDays
                  ? `${m.durationDays} días${m.durationBasis === "end" && m.startDate ? " (calculados, contando el inicio)" : ""}`
                  : "No informada"}
                {m.durationBasis === "days" &&
                  m.startDate &&
                  " · Fin calculado contando el inicio como día 1"}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>{revision?.professionalSource ? "Fuente publicada" : "Fuente declarada"}</dt>
          <dd className="care-literal">{content.source || "No informada"}</dd>
        </div>
        <div>
          <dt>Fecha de la indicación</dt>
          <dd>{calendar(content.indicationDate)}</dd>
        </div>
        <div>
          <dt>{revision?.professionalSource ? "Profesional publicador" : "Profesional declarado"}</dt>
          <dd>{content.professional || "No informado"}</dd>
        </div>
      </dl>
      {content.note && (
        <div className="care-med-note">
          <strong>Nota compartida</strong>
          <p className="care-literal">{content.note}</p>
          {revision?.noteAuthor && (
            <small>
              Registrada por {revision.noteAuthor.name} · {timestamp(revision.noteAuthor.at)}
            </small>
          )}
        </div>
      )}
      {missing.length > 0 && (
        <p className="care-note">
          Sin informar: {missing.join(", ")}. Podés guardar la carga así, sin completar lo que no
          conocés.
        </p>
      )}
    </div>
  )
}
