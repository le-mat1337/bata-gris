"use client"
import { useRef, useState } from "react"
import { Check } from "lucide-react"
import type { ZodError } from "zod"
import { DIAGNOSTICOS } from "@/lib/care/catalogos"
import { personalCreateSchema, personalUpdateSchema } from "@/lib/care/personal"
import { DateParts } from "./ui"

// CU-11 (feedback de la CEO): «agregar a una nueva persona si me toca cuidarla». Datos que la familia carga
// y corrige: nombre, nacimiento opcional y diagnósticos de la lista del prototipo, con «Otro» escrito.

export type PersonaDatos = { name: string; birthDate: string; conditions: string[]; conditionOther: string }
export const personaVacia: PersonaDatos = { name: "", birthDate: "", conditions: [], conditionOther: "" }
const datos = (v: PersonaDatos) => ({ name: v.name, birthDate: v.birthDate || null, conditions: v.conditions, conditionOther: v.conditionOther.trim() || null })

/** Primer problema del formulario, en el orden en que se ve. */
function problema(e: ZodError) {
  const campos = new Set(e.issues.map((i) => String(i.path[0])))
  if (campos.has("name")) return "Escribí su nombre (de 2 a 120 letras)."
  if (campos.has("relationship")) return "Contá qué es tuyo, por ejemplo «mi mamá»."
  if (campos.has("birthDate")) return "Revisá la fecha de nacimiento: día, mes y año, y que no sea futura."
  return "Revisá los diagnósticos: hasta 20, sin repetir, y «otro» de hasta 200 letras."
}
export function comandoCrear(operationId: string, relationship: string, v: PersonaDatos) {
  const r = personalCreateSchema.safeParse({ kind: "personal_create", operationId, relationship, ...datos(v) })
  return r.success ? { ok: true as const, command: r.data } : { ok: false as const, error: problema(r.error) }
}
export function comandoEditar(operationId: string, expectedVersion: number, v: PersonaDatos) {
  const r = personalUpdateSchema.safeParse({ kind: "personal_update", operationId, expectedVersion, ...datos(v) })
  return r.success ? { ok: true as const, command: r.data } : { ok: false as const, error: problema(r.error) }
}

export function PersonaCampos({ id, v, onChange, relacion, disabled }: { id: string; v: PersonaDatos; onChange: (v: PersonaDatos) => void; relacion?: { value: string; onChange: (s: string) => void }; disabled?: boolean }) {
  const [otro, setOtro] = useState(Boolean(v.conditionOther))
  const rara = v.conditions.includes("Enfermedad rara")
  const set = (patch: Partial<PersonaDatos>) => onChange({ ...v, ...patch })
  const chip = (on: boolean) => `cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`
  return (
    <div className="space-y-4">
      {/* L9: con relación, nombre y relación van lado a lado desde 640 px. */}
      <div className={relacion ? "grid gap-4 sm:grid-cols-2" : undefined}>
        <div>
          <label className="cuidado-label" htmlFor={`${id}-nombre`}>
            Nombre y apellido
          </label>
          <input id={`${id}-nombre`} className="cuidado-field" maxLength={120} autoComplete="off" value={v.name} disabled={disabled} onChange={(e) => set({ name: e.target.value })} />
        </div>
        {relacion && (
          <div>
            <label className="cuidado-label" htmlFor={`${id}-relacion`}>
              ¿Qué es tuyo?
            </label>
            <input id={`${id}-relacion`} className="cuidado-field" maxLength={120} placeholder="ej: mi mamá, mi tío" value={relacion.value} disabled={disabled} onChange={(e) => relacion.onChange(e.target.value)} />
          </div>
        )}
      </div>
      <DateParts id={`${id}-nacimiento`} legend="Fecha de nacimiento (opcional)" value={v.birthDate || null} disabled={disabled} onChange={(iso) => set({ birthDate: iso })} />
      <fieldset disabled={disabled}>
        <legend className="cuidado-label">¿Tiene algún diagnóstico? Podés marcar varios (opcional)</legend>
        <div className="flex flex-wrap gap-2">
          {DIAGNOSTICOS.map((d) => {
            const on = v.conditions.includes(d)
            return (
              <button key={d} type="button" aria-pressed={on} className={chip(on)} onClick={() => set({ conditions: on ? v.conditions.filter((x) => x !== d) : [...v.conditions, d] })}>
                {on && <Check className="h-4 w-4" aria-hidden="true" />}
                {d}
              </button>
            )
          })}
          <button
            type="button"
            aria-pressed={otro}
            className={chip(otro)}
            onClick={() => {
              if (otro && !rara) set({ conditionOther: "" })
              setOtro(!otro)
            }}
          >
            {otro && <Check className="h-4 w-4" aria-hidden="true" />}
            Otro
          </button>
        </div>
      </fieldset>
      {(otro || rara) && (
        <div>
          <label className="cuidado-label" htmlFor={`${id}-otro`}>
            {rara && !otro ? "¿Qué enfermedad rara?" : "¿Cuál? Escribila o dictala con el micrófono del teclado"}
          </label>
          <input id={`${id}-otro`} className="cuidado-field" maxLength={200} value={v.conditionOther} disabled={disabled} onChange={(e) => set({ conditionOther: e.target.value })} />
        </div>
      )}
    </div>
  )
}

/** «Otra persona que cuidás»: la carga la cuenta y entra directo a su inicio. */
export function NuevaPersona() {
  const [v, setV] = useState<PersonaDatos>(personaVacia)
  const [rel, setRel] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const op = useRef<string | null>(null)
  // Cambiar algo después de un intento fallido es un pedido nuevo.
  const change = (next: PersonaDatos) => {
    op.current = null
    setError("")
    setV(next)
  }
  async function submit() {
    op.current ??= crypto.randomUUID()
    const c = comandoCrear(op.current, rel, v)
    if (!c.ok) return setError(c.error)
    setBusy(true)
    setError("")
    try {
      const r = await fetch("/api/care/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c.command) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw Error(d.error || "No pudimos cargarla. Reintentá.")
      window.location.assign(`/cuidado/${d.circleId}`)
    } catch (e) {
      setError(e instanceof TypeError ? "No pudimos confirmarlo. Reintentá: si ya se había guardado, no se carga dos veces." : (e as Error).message)
      setBusy(false)
    }
  }
  return (
    <form
      aria-label="Cargar a la persona que cuidás"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <PersonaCampos
        id="np"
        v={v}
        onChange={change}
        disabled={busy}
        relacion={{
          value: rel,
          onChange: (s) => {
            op.current = null
            setError("")
            setRel(s)
          },
        }}
      />
      {error && (
        <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
          {error}
        </p>
      )}
      <button className="cuidado-btn w-full sm:w-auto" disabled={busy}>
        {busy ? "Cargando…" : "Cargar y empezar"}
      </button>
    </form>
  )
}
