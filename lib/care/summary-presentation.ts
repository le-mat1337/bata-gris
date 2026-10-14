import type { SummaryRecord } from "./summaries"
import { newsCategories, newsWhen } from "./news"
import {
  missingInformation,
  regimen,
  type InstructionRevision,
} from "./instructions"
import { occasionState } from "./follow-up"
export const CARE_SUMMARY_NOTICE =
  "Información aportada por pacientes/cuidadores. No es un documento clínico confirmado ni un diagnóstico, examen físico o hallazgo profesional."
export type SummarySection = { title: string; lines: string[] }
const states = {
  active: "Registrada activa",
  suspended: "Suspensión declarada",
  archived: "Archivada",
}
function revision(r: InstructionRevision): string[] {
  const c = r.content,
    m = c.medication
  return [
    `Versión ${r.version} · ${states[r.state]} · ${r.reviewer.name} · registrada ${r.reviewer.at}`,
    m ? `${m.name} · ${regimen(c)}` : c.receivedText || "Texto no informado",
    ...(m
      ? [
          `Texto recibido: ${c.receivedText ?? "No informado"}`,
          `Inicio declarado: ${m.startDate ?? "No informado"} · Fin: ${m.endDate ?? "No informado"} · Días: ${m.durationDays ?? "No informados"}`,
        ]
      : []),
    `Fuente declarada: ${c.source ?? "No informada"} · Profesional declarado: ${c.professional ?? "No informado"} · Fecha de indicación: ${c.indicationDate ?? "No informada"}`,
    ...(c.note ? [`Nota compartida: ${c.note}`] : []),
    ...(r.reason ? [`Motivo declarado: ${r.reason}`] : []),
    `Datos faltantes: ${missingInformation(c).join(", ") || "Ninguno de los campos previstos"}`,
  ]
}
// This is the only content projection for screen, clipboard and PDF. No recalculation at export time.
export function summarySections(r: SummaryRecord): SummarySection[] {
  const d = r.document,
    c = d.counts
  const sections: SummarySection[] = [
    {
      title: "Resumen del cuidado",
      lines: [
        CARE_SUMMARY_NOTICE,
        `${d.patient.name} · ${d.patient.hospitalName}`,
        `Del ${d.period.from} al ${d.period.to}, inclusive. Zona de referencia: ${d.period.zone}.`,
        `Versión ${r.version || "en vista previa"} · Corte y generación: ${d.cutoff}`,
        `Preparó: ${d.preparedBy.name} · ${d.preparedBy.at}`,
        `Identificador: ${r.id}${r.previousId ? ` · Versión anterior: ${r.previousId}` : ""}`,
        "Cada programación conserva su fecha local y zona de origen. La fecha de carga no demuestra vigencia clínica.",
        `Novedades seleccionadas: ${d.selection.included} de ${d.selection.eligible}; excluidas: ${d.selection.excluded}. Esta selección no cambia las cifras de seguimiento.`,
      ],
    },
    {
      title: "Seguimiento del período",
      lines: [
        c.applicable
          ? `Ocasiones aplicables: ${c.applicable}. Con resultado vigente: ${c.done + c.notDone} / ${c.applicable} (${Math.round((100 * (c.done + c.notDone)) / c.applicable)}%).`
          : "Sin ocasiones",
        `Realizadas declaradas: ${c.done} · No realizadas declaradas: ${c.notDone}`,
        `Sin registro: ${c.missing} · Pendientes futuras: ${c.pending} · Canceladas: ${c.cancelled}`,
        `Resultados conservados sobre ocasiones canceladas: ${c.cancelledWithResult} (fuera del denominador).`,
        "Sin registro no significa no realizada. Condiciones no declaradas y ocasiones canceladas no integran el denominador. Cada resultado se cuenta una vez en el día previsto, aunque se haya declarado para otro día o se haya registrado después.",
      ],
    },
    {
      title: "Medicación registrada activa al corte",
      lines: d.instructions
        .filter(
          (i) =>
            i.current.content.kind === "medication" &&
            i.current.state === "active",
        )
        .flatMap((i) => [
          `Indicación ${i.id}${i.retrospective ? " · cargada después del período" : ""}`,
          ...revision(i.current),
        ]),
    },
    {
      title: "Pautas registradas y versiones del período",
      lines: d.instructions.flatMap((i) => [
        `Indicación ${i.id} · Autor inicial: ${i.creator.name} · Carga: ${i.creator.at}${i.retrospective ? " · Información cargada retrospectivamente" : ""}`,
        ...(i.neverOrganized
          ? [
              "Nunca tuvo seguimiento organizado: no permite evaluar ocasiones ni inferir incumplimiento.",
            ]
          : []),
        ...i.revisions.flatMap(revision),
        ...(!i.revisions.length
          ? [
              "Sin versión atribuible al período; se conserva como información actual al corte.",
            ]
          : []),
      ]),
    },
  ]
  const groups = [
    ["period", "Novedades y preguntas del período"],
    ["unknown", "Registradas en este período, fecha del hecho desconocida"],
    ["older_question", "Preguntas pendientes anteriores al período"],
  ] as const
  for (const [key, title] of groups)
    sections.push({
      title,
      lines: d.news
        .filter((n) => n.section === key)
        .flatMap((n) => [
          `${newsCategories[n.current.content.category]}${n.current.content.questionState ? ` · ${n.current.content.questionState === "pending" ? "Pendiente" : "Resuelta según declaración"}` : ""} · ${newsWhen(n.current.content)}`,
          n.current.content.text,
          `Autor inicial: ${n.creator.name} · Escrito: ${n.creator.at}. Versión ${n.current.version} por ${n.current.author.name} · ${n.current.author.at}. Fuente: ${n.id}.`,
          ...(n.current.content.instructionId
            ? [
                `Vínculo: indicación ${n.current.content.instructionId}, versión ${n.current.content.sourceVersion}${n.current.content.scheduleId ? ` · programación ${n.current.content.scheduleId} · ocasión ${n.current.content.key}` : ""}. Anotar no cambia el resultado de seguimiento.`,
              ]
            : []),
          ...(n.current.content.questionState === "resolved"
            ? [
                "La resolución fue declarada por el círculo; no es una respuesta médica verificada.",
              ]
            : []),
        ]),
    })
  sections.push({
    title: "Organización, ocasiones y procedencia incorporada",
    lines: d.schedules.flatMap((s) => [
      `Programación ${s.id} · Indicación ${s.instructionId}, versión ${s.sourceVersion} · ${s.config.zone}`,
      `Inicio: ${s.config.start} · Fin inclusivo: ${s.config.end ?? "No definido"} · Organizó: ${s.name} · Registro: ${s.createdAt}`,
      ...(s.closedAt ? [`Cierre: ${s.closedAt} · ${s.reason}`] : []),
      ...revision(s.source),
      ...s.occasions.flatMap((o) => [
        `${o.date} · ${o.label} · ${s.config.zone}${o.at ? ` · ${o.at}` : " · sin hora"} · ${occasionState(o, s.config.zone, new Date(d.cutoff))}${o.anomaly ? " · anomalía de calendario" : ""} · ocasión ${o.key}`,
        ...o.history.map(
          (h, j) =>
            `${j === 0 ? "Resultado vigente" : "Antecedente"} v${h.version}: ${h.outcome === null ? "Retirado" : h.outcome === "done" ? "Realizada declarada" : "No realizada declarada"} · Hecho declarado: ${h.precision === "instant" ? h.at : (h.date ?? "No informado")} · Registró ${h.name} el ${h.recordedAt}${h.note ? ` · Nota: ${h.note}` : ""}`,
        ),
      ]),
      ...(!s.occasions.length
        ? [
            "Sin ocasiones en este período; las condiciones no declaradas no generan obligaciones.",
          ]
        : []),
    ]),
  })
  sections.push({
    title: "Alcances y datos faltantes",
    lines: [
      "Sin novedades registradas no equivale a ausencia de síntomas. Los relatos y las marcas son declaraciones; si difieren, se conservan ambas fuentes sin interpretación clínica.",
      "Las fechas de registro, del hecho y de corrección son distintas. La medicación activa al corte describe el registro, no una confirmación de vigencia clínica.",
      "Solo se incluyen las fuentes de esta versión. Los respaldos originales, otras notas del círculo y el bienestar privado no forman parte del documento.",
      "Preparar o copiar no comparte automáticamente en BataGris. Retirar una publicación impide nuevas lecturas; no retira copias ya descargadas.",
    ],
  })
  return sections.map((s) => ({
    ...s,
    lines: s.lines.length
      ? s.lines
      : [
          s.title.includes("Novedades") || s.title.includes("fecha del hecho")
            ? "Sin novedades registradas en esta selección."
            : "Sin registros incluidos.",
        ],
  }))
}
export function summaryText(r: SummaryRecord) {
  return summarySections(r)
    .map((s) => s.title + "\n" + s.lines.join("\n"))
    .join("\n\n")
}
