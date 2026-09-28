"use client"
import { useRef } from "react"
import type { GuidedReview, GuidedItem } from "@/lib/schemas/guided-review"
import { sourceItem, DECISION_LABELS } from "@/lib/consultations/guided-review"
import { FIELD_LABELS, VITAL_LABELS } from "@/lib/consultations/section-text"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
const selectStyle = "min-h-11 max-w-full rounded-md border bg-white p-2 text-sm"
export function ShortText({
  label,
  value,
  onChange,
  multiline = false,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  multiline?: boolean
}) {
  return (
    <label className="block space-y-1 text-sm font-medium">
      {label}
      {multiline ? (
        <Textarea
          aria-label={label}
          value={value}
          maxLength={2000}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input aria-label={label} value={value} maxLength={2000} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  )
}
export function EditableList({
  label,
  values,
  onChange,
}: {
  label: string
  values: string[]
  onChange: (v: string[]) => void
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      {values.map((v, i) => (
        <div key={i} className="flex items-start gap-2">
          <Input
            aria-label={`${label} ${i + 1}`}
            maxLength={2000}
            value={v}
            onChange={(e) => onChange(values.map((t, n) => (n === i ? e.target.value : t)))}
          />
          <Button
            variant="ghost"
            aria-label={`Quitar ${label} ${i + 1}`}
            onClick={() => onChange(values.filter((_, n) => n !== i))}
          >
            Quitar
          </Button>
        </div>
      ))}
      <Button variant="outline" disabled={values.length >= 100} onClick={() => onChange([...values, ""])}>
        Agregar {label.toLowerCase()}
      </Button>
    </div>
  )
}
export function Reason({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const options = ["No corresponde al caso", "Información insuficiente", "Duplicado"]
  const mode = options.includes(value) ? value : value ? "Otro" : ""
  return (
    <div className="space-y-2">
      <label className="block text-sm">
        {label}
        <select
          aria-label={label}
          className={`${selectStyle} block w-full`}
          value={mode}
          onChange={(e) => onChange(e.target.value === "Otro" ? " " : e.target.value)}
        >
          <option value="">Elegí un motivo</option>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
          <option>Otro</option>
        </select>
      </label>
      {mode === "Otro" && <ShortText label="Otro motivo" value={value} onChange={onChange} />}
    </div>
  )
}
export function GuidedSectionEditor({
  value: g,
  onChange,
}: {
  value: GuidedReview
  onChange: (v: GuidedReview) => void
}) {
  const summary = useRef<HTMLTextAreaElement>(null)
  if (g.sectionKey === "resumenClinico")
    return (
      <div className="space-y-3">
        <p className="text-sm">
          Seleccioná el fragmento que querés corregir o quitar. También podés usar Mayús y las flechas.
        </p>
        <Textarea
          ref={summary}
          aria-label="Resumen para seleccionar un fragmento"
          readOnly
          value={g.text}
          rows={7}
          onKeyDown={(event) => {
            // Chromium does not move the caret with arrows in a readonly textarea.
            // Keep selection keyboard-operable without allowing whole-text edits.
            const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]
            if (!keys.includes(event.key) || event.altKey) return
            event.preventDefault()
            const input = event.currentTarget
            const backward = input.selectionDirection === "backward"
            const anchor = backward ? input.selectionEnd : input.selectionStart
            const cursor = backward ? input.selectionStart : input.selectionEnd
            const control = event.ctrlKey || event.metaKey
            const lineStart = g.text.lastIndexOf("\n", cursor - 1) + 1
            const newline = g.text.indexOf("\n", cursor)
            const lineEnd = newline < 0 ? g.text.length : newline
            let next = cursor
            if (event.key === "Home") next = control ? 0 : lineStart
            if (event.key === "End") next = control ? g.text.length : lineEnd
            if (event.key === "ArrowLeft")
              next = control
                ? cursor - (g.text.slice(0, cursor).match(/\S+\s*$|\s+$/)?.[0].length ?? 1)
                : !event.shiftKey && input.selectionStart !== input.selectionEnd
                  ? input.selectionStart
                  : cursor - 1
            if (event.key === "ArrowRight")
              next = control
                ? cursor + (g.text.slice(cursor).match(/^\s*\S+\s*|^\s+/)?.[0].length ?? 1)
                : !event.shiftKey && input.selectionStart !== input.selectionEnd
                  ? input.selectionEnd
                  : cursor + 1
            if (event.key === "ArrowUp") {
              const previousStart = g.text.lastIndexOf("\n", lineStart - 2) + 1
              next = lineStart === 0 ? 0 : Math.min(lineStart - 1, previousStart + cursor - lineStart)
            }
            if (event.key === "ArrowDown") {
              const followingEnd = g.text.indexOf("\n", lineEnd + 1)
              next =
                lineEnd === g.text.length
                  ? g.text.length
                  : Math.min(
                      followingEnd < 0 ? g.text.length : followingEnd,
                      lineEnd + 1 + cursor - lineStart,
                    )
            }
            next = Math.max(0, Math.min(g.text.length, next))
            input.setSelectionRange(
              event.shiftKey ? Math.min(anchor, next) : next,
              event.shiftKey ? Math.max(anchor, next) : next,
              event.shiftKey && next < anchor ? "backward" : "forward",
            )
          }}
        />
        <Button
          variant="outline"
          onClick={() => {
            const e = summary.current
            if (e && e.selectionEnd > e.selectionStart)
              onChange({
                ...g,
                fragment: {
                  start: e.selectionStart,
                  end: e.selectionEnd,
                  replacement: g.text.slice(e.selectionStart, e.selectionEnd),
                },
              })
          }}
        >
          Corregir fragmento seleccionado
        </Button>
        {g.fragment && (
          <div className="space-y-3 rounded-lg border bg-slate-50 p-3">
            <ShortText
              label="Corrección del fragmento"
              multiline
              value={g.fragment.replacement}
              onChange={(replacement) => onChange({ ...g, fragment: { ...g.fragment!, replacement } })}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  const { fragment, ...rest } = g
                  onChange({
                    ...rest,
                    text:
                      g.text.slice(0, fragment!.start) + fragment!.replacement + g.text.slice(fragment!.end),
                  })
                }}
              >
                Aplicar corrección
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  const { fragment, ...rest } = g
                  onChange({ ...rest, text: g.text.slice(0, fragment!.start) + g.text.slice(fragment!.end) })
                }}
              >
                Quitar fragmento
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const { fragment, ...rest } = g
                  void fragment
                  onChange(rest)
                }}
              >
                Cancelar fragmento
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  if (g.sectionKey === "disclaimer")
    return (
      <ShortText
        label="Observación sobre el alcance (opcional)"
        multiline
        value={g.observation}
        onChange={(observation) => onChange({ ...g, observation })}
      />
    )
  if (g.sectionKey === "datosClinicosEstructurados")
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          No informado significa que falta el dato; no equivale a una negación. Las correcciones corresponden
          a esta consulta y no actualizan la ficha administrativa.
        </p>
        {(
          [...Object.entries(FIELD_LABELS), ["signosVitales", "Signos vitales"]] as [
            keyof Omit<typeof g.data, "datosContextuales">,
            string,
          ][]
        ).map(([key, label]) => {
          const field = g.data[key]
          const set = (v: unknown) => onChange({ ...g, data: { ...g.data, [key]: v } })
          return (
            <div key={key} className="space-y-3 rounded-lg border p-3">
              <label className="flex flex-wrap items-center justify-between gap-2 font-medium">
                {label}
                <select
                  aria-label={`Estado de ${label}`}
                  className={selectStyle}
                  value={field.estado}
                  onChange={(e) => {
                    if (
                      field.estado === "informado" &&
                      JSON.stringify(field.valor).length > 2 &&
                      e.target.value !== "informado" &&
                      !window.confirm(
                        "El valor quedará fuera de esta versión. Podés deshacer o cancelar la edición. ¿Continuar?",
                      )
                    )
                      return
                    set(
                      e.target.value === "informado"
                        ? {
                            estado: "informado",
                            valor: key === "motivoConsulta" ? "" : key === "signosVitales" ? {} : [],
                          }
                        : { estado: e.target.value },
                    )
                  }}
                >
                  <option value="informado">Informado</option>
                  <option value="negado_explicitamente">
                    {key === "signosVitales" ? "Referidos como no tomados" : "Negado explícitamente"}
                  </option>
                  <option value="no_informado">No informado</option>
                </select>
              </label>
              {field.estado === "informado" &&
                (typeof field.valor === "string" ? (
                  <ShortText
                    label={`Valor de ${label}`}
                    value={field.valor}
                    onChange={(valor) => set({ ...field, valor })}
                  />
                ) : Array.isArray(field.valor) ? (
                  <EditableList
                    label={label}
                    values={field.valor}
                    onChange={(valor) => set({ ...field, valor })}
                  />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Object.entries(VITAL_LABELS).map(([k, l]) => (
                      <ShortText
                        key={k}
                        label={l}
                        value={(field.valor as Record<string, string>)[k] ?? ""}
                        onChange={(v) =>
                          set({ ...field, valor: { ...(field.valor as Record<string, string>), [k]: v } })
                        }
                      />
                    ))}
                  </div>
                ))}
            </div>
          )
        })}
        <details className="rounded border p-3">
          <summary>Datos contextuales mencionados</summary>
          <div className="mt-3 space-y-3">
            <ShortText
              label="Edad mencionada"
              value={g.data.datosContextuales.edadMencionada ?? ""}
              onChange={(v) =>
                onChange({
                  ...g,
                  data: {
                    ...g.data,
                    datosContextuales: { ...g.data.datosContextuales, edadMencionada: v || null },
                  },
                })
              }
            />
            <ShortText
              label="Género mencionado"
              value={g.data.datosContextuales.generoMencionado ?? ""}
              onChange={(v) =>
                onChange({
                  ...g,
                  data: {
                    ...g.data,
                    datosContextuales: { ...g.data.datosContextuales, generoMencionado: v || null },
                  },
                })
              }
            />
            <label>
              Embarazo
              <select
                aria-label="Estado de embarazo mencionado"
                className={`${selectStyle} block`}
                value={g.data.datosContextuales.embarazoMencionado}
                onChange={(e) =>
                  onChange({
                    ...g,
                    data: {
                      ...g.data,
                      datosContextuales: {
                        ...g.data.datosContextuales,
                        embarazoMencionado: e.target.value as "informado",
                      },
                    },
                  })
                }
              >
                <option value="no_informado">No informado</option>
                <option value="informado">Mencionado en la consulta</option>
                <option value="negado_explicitamente">Negado explícitamente</option>
              </select>
            </label>
          </div>
        </details>
      </div>
    )
  const rows: (GuidedItem & {
    probability?: string
    fundamento?: string
    favor?: string[]
    contra?: string[]
  })[] = "items" in g ? g.items : g.alerts
  const updateRows = (next: typeof rows) =>
    onChange("items" in g ? ({ ...g, items: next } as GuidedReview) : { ...g, alerts: next })
  const setRow = (id: string, patch: Partial<GuidedItem>) =>
    updateRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const decisions =
    g.sectionKey === "preguntasFaltantes"
      ? (["pending", "answered", "not_applicable"] as const)
      : g.sectionKey === "limitaciones"
        ? (["keep", "clarified", "not_applicable"] as const)
        : (["keep", "exclude"] as const)
  return (
    <div className="space-y-4">
      {g.sectionKey === "triage" && (
        <>
          <label className="block font-medium">
            Nivel orientativo revisado
            <select
              aria-label="Nivel orientativo revisado"
              className={`${selectStyle} ml-2`}
              value={g.level}
              onChange={(e) => onChange({ ...g, level: e.target.value as typeof g.level })}
            >
              {["bajo", "moderado", "alto", "emergencia"].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <ShortText
            label="Fundamento de la clasificación"
            multiline
            value={g.fundamento}
            onChange={(fundamento) => onChange({ ...g, fundamento })}
          />
          <h4>Alertas</h4>
        </>
      )}
      {rows.map((r, i) => (
        <div key={r.id} className="space-y-3 rounded-lg border bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {r.source === null ? "Añadido por el médico" : "Propuesta original"} · {i + 1}
            </span>
            <select
              aria-label={`Decisión del elemento ${i + 1}`}
              className={selectStyle}
              value={r.decision}
              onChange={(e) => setRow(r.id, { decision: e.target.value as GuidedItem["decision"] })}
            >
              {decisions.map((d) => (
                <option key={d} value={d}>
                  {g.sectionKey === "limitaciones" && d === "keep" ? "Sigue vigente" : DECISION_LABELS[d]}
                </option>
              ))}
            </select>
          </div>
          <ShortText
            label={`${g.sectionKey === "diagnosticosDiferenciales" ? "Hipótesis" : "Elemento"} ${i + 1}`}
            value={r.text}
            onChange={(text) => setRow(r.id, { text })}
          />
          {r.decision === "exclude" || r.decision === "not_applicable" ? (
            <Reason
              label={`Motivo del elemento ${i + 1}`}
              value={r.reason}
              onChange={(reason) => setRow(r.id, { reason })}
            />
          ) : r.decision === "answered" || r.decision === "clarified" ? (
            <ShortText
              label={r.decision === "answered" ? `Respuesta ${i + 1}` : `Aclaración ${i + 1}`}
              multiline
              value={r.reason}
              onChange={(reason) => setRow(r.id, { reason })}
            />
          ) : null}
          {"probability" in r && r.decision !== "exclude" && (
            <>
              <label className="block text-sm">
                Probabilidad
                <select
                  aria-label={`Probabilidad de hipótesis ${i + 1}`}
                  className={`${selectStyle} ml-2`}
                  value={String(r.probability)}
                  onChange={(e) =>
                    updateRows(
                      rows.map((v) =>
                        v.id === r.id ? { ...v, probability: e.target.value } : v,
                      ) as typeof rows,
                    )
                  }
                >
                  <option value="">Elegí probabilidad</option>
                  {["baja", "media", "alta"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <details>
                <summary className="cursor-pointer text-sm text-primary">
                  Ajustar fundamento y evidencia
                </summary>
                <div className="mt-3 space-y-3">
                  <ShortText
                    label={`Fundamento de hipótesis ${i + 1}`}
                    multiline
                    value={r.fundamento ?? ""}
                    onChange={(fundamento) =>
                      updateRows(rows.map((v) => (v.id === r.id ? { ...v, fundamento } : v)))
                    }
                  />
                  <EditableList
                    label={`Evidencia a favor ${i + 1}`}
                    values={r.favor ?? []}
                    onChange={(favor) => updateRows(rows.map((v) => (v.id === r.id ? { ...v, favor } : v)))}
                  />
                  <EditableList
                    label={`Evidencia en contra ${i + 1}`}
                    values={r.contra ?? []}
                    onChange={(contra) => updateRows(rows.map((v) => (v.id === r.id ? { ...v, contra } : v)))}
                  />
                </div>
              </details>
            </>
          )}
          {r.source === null && (
            <Button variant="ghost" onClick={() => updateRows(rows.filter((v) => v.id !== r.id))}>
              Quitar elemento añadido {i + 1}
            </Button>
          )}
        </div>
      ))}
      <Button
        variant="outline"
        disabled={rows.length >= 100}
        onClick={() => {
          const item = sourceItem("", null)
          updateRows([
            ...rows,
            g.sectionKey === "diagnosticosDiferenciales"
              ? { ...item, probability: "", fundamento: "", favor: [], contra: [] }
              : g.sectionKey === "preguntasFaltantes"
                ? { ...item, decision: "pending" }
                : item,
          ] as typeof rows)
        }}
      >
        {g.sectionKey === "diagnosticosDiferenciales" ? "Agregar hipótesis propia" : "Agregar elemento"}
      </Button>
    </div>
  )
}
