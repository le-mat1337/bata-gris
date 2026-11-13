"use client"
import { useRef, useState } from "react"
import { Check } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import type { ZodError } from "zod"
import { DIAGNOSTICOS, opcionesCatalogo } from "@/lib/care/catalogos"
import { personalCreateSchema, personalUpdateSchema } from "@/lib/care/personal"
import { DateParts } from "./ui"

// CU-11 (feedback de la CEO): «agregar a una nueva persona si me toca cuidarla». Datos que la familia carga
// y corrige: nombre, nacimiento opcional y diagnósticos de la lista del prototipo, con «Otro» escrito.

export type PersonaDatos = { name: string; birthDate: string; conditions: string[]; conditionOther: string }
export const personaVacia: PersonaDatos = { name: "", birthDate: "", conditions: [], conditionOther: "" }
const datos = (v: PersonaDatos) => ({ name: v.name, birthDate: v.birthDate || null, conditions: v.conditions, conditionOther: v.conditionOther.trim() || null })

/** Primer problema del formulario, en el orden en que se ve: la clave de su texto en careOnboarding.personForm. */
export type ProblemaPersona = "errorName" | "errorRelationship" | "errorBirthDate" | "errorConditions"
function problema(e: ZodError): ProblemaPersona {
  const campos = new Set(e.issues.map((i) => String(i.path[0])))
  if (campos.has("name")) return "errorName"
  if (campos.has("relationship")) return "errorRelationship"
  if (campos.has("birthDate")) return "errorBirthDate"
  return "errorConditions"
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
  const t = useTranslations("careOnboarding.personForm")
  const locale = useLocale()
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
            {t("name")}
          </label>
          <input id={`${id}-nombre`} className="cuidado-field" maxLength={120} autoComplete="off" value={v.name} disabled={disabled} onChange={(e) => set({ name: e.target.value })} />
        </div>
        {relacion && (
          <div>
            <label className="cuidado-label" htmlFor={`${id}-relacion`}>
              {t("relationship")}
            </label>
            <input id={`${id}-relacion`} className="cuidado-field" maxLength={120} placeholder={t("relationshipPlaceholder")} value={relacion.value} disabled={disabled} onChange={(e) => relacion.onChange(e.target.value)} />
          </div>
        )}
      </div>
      <DateParts id={`${id}-nacimiento`} legend={t("birth")} value={v.birthDate || null} disabled={disabled} onChange={(iso) => set({ birthDate: iso })} />
      <fieldset disabled={disabled}>
        <legend className="cuidado-label">{t("diagnoses")}</legend>
        <div className="flex flex-wrap gap-2">
          {opcionesCatalogo(locale, "diagnosticos", DIAGNOSTICOS).map(({ valor: d, texto }) => {
            const on = v.conditions.includes(d)
            return (
              <button key={d} type="button" aria-pressed={on} className={chip(on)} onClick={() => set({ conditions: on ? v.conditions.filter((x) => x !== d) : [...v.conditions, d] })}>
                {on && <Check className="h-4 w-4" aria-hidden="true" />}
                {texto}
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
            {t("other")}
          </button>
        </div>
      </fieldset>
      {(otro || rara) && (
        <div>
          <label className="cuidado-label" htmlFor={`${id}-otro`}>
            {rara && !otro ? t("rareWhich") : t("otherWhich")}
          </label>
          <input id={`${id}-otro`} className="cuidado-field" maxLength={200} value={v.conditionOther} disabled={disabled} onChange={(e) => set({ conditionOther: e.target.value })} />
        </div>
      )}
    </div>
  )
}

/** «Otra persona que cuidás»: la carga la cuenta y entra directo a su inicio. */
export function NuevaPersona() {
  const t = useTranslations("careOnboarding.personForm")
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
    if (!c.ok) return setError(t(c.error))
    setBusy(true)
    setError("")
    try {
      const r = await fetch("/api/care/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c.command) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw Error(d.error || t("saveError"))
      window.location.assign(`/cuidado/${d.circleId}`)
    } catch (e) {
      setError(e instanceof TypeError ? t("unconfirmed") : (e as Error).message)
      setBusy(false)
    }
  }
  return (
    <form
      aria-label={t("formLabel")}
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
        {busy ? t("submitting") : t("submit")}
      </button>
    </form>
  )
}
