"use client"
import { useRef, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import * as AlertDialog from "@radix-ui/react-alert-dialog"
import { LogOut, Pencil } from "lucide-react"
import { useTranslations } from "next-intl"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { personaSchema } from "@/lib/care/quick-items"
import { firstName } from "../proto/people"
import type { PersonalProfileState } from "../proto/profile"
import { useToast } from "../proto/shell"
import { esPersonal, lugarDe } from "@/lib/care/personal"
import { useCareAccess } from "../frame/access"
import { comandoEditar, PersonaCampos, type PersonaDatos } from "./person-form"

// CU-10 (feedback de la CEO): «poder editar la información de los familiares, porque tal vez murió y
// puede utilizar otro familiar». La ficha sigue siendo del hospital; cada cuenta elige cómo llama a la
// persona (alias privado) y quien cuida puede dejar de acompañar por su cuenta, sin borrar historia.
// CU-11: si la persona la cargó la familia, sus datos se corrigen acá y los ven todos los que la cuidan.
const dialog = "cuidado-dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 p-6"
const overlay = "fixed inset-0 z-50 bg-[#2a214866]"

export function PersonActions({ patient, profile }: { patient: CarePatientSummary; profile: PersonalProfileState }) {
  const t = useTranslations("careOnboarding")
  const tw = useTranslations("careWellbeing")
  const toast = useToast()
  const access = useCareAccess()
  const propia = esPersonal(patient)
  const first = firstName(patient.name)
  const [datos, setDatos] = useState<PersonaDatos | null>(null)
  const editOp = useRef<string | null>(null)
  const original = useRef("")
  const current = profile.data?.personas?.[patient.circleId]
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState({ alias: "", relacion: "" })
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [leave, setLeave] = useState(false)
  const [leaveError, setLeaveError] = useState("")
  const leaveOp = useRef<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const focusBack = (e: Event) => {
    if (!opener.current?.isConnected) return
    e.preventDefault()
    opener.current.focus()
  }

  async function saveAlias() {
    const alias = v.alias.trim()
    let cambio = null as ReturnType<typeof comandoEditar> | null
    if (propia && datos && patient.person && JSON.stringify(datos) !== original.current) {
      editOp.current ??= crypto.randomUUID()
      cambio = comandoEditar(editOp.current, patient.person.version, datos)
      if (!cambio.ok) return setError(t(`personForm.${cambio.error}`))
    }
    const personas = { ...(profile.data?.personas ?? {}) }
    if (alias) {
      const parsed = personaSchema.safeParse({ alias, relacion: v.relacion.trim() })
      if (!parsed.success) return setError(t("personActions.aliasError"))
      personas[patient.circleId] = parsed.data
    } else delete personas[patient.circleId]
    setBusy(true)
    try {
      if (cambio?.ok) {
        const r = await fetch(`/api/care/circles/${patient.circleId}/person`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambio.command) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw Error(d.error || t("personActions.dataSaveError"))
        editOp.current = null
        access.retry()
      }
      if ((current?.alias ?? "") !== alias || (current?.relacion ?? "") !== v.relacion.trim()) await profile.save({ personas })
      toast(propia ? t("personActions.dataSaved") : alias ? t("personActions.aliasSaved") : t("personActions.aliasCleared"))
      setEdit(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function confirmLeave() {
    setBusy(true)
    setLeaveError("")
    leaveOp.current ??= crypto.randomUUID()
    try {
      const r = await fetch(`/api/care/circles/${patient.circleId}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "member_leave", operationId: leaveOp.current }),
      })
      const d = await r.json().catch(() => ({}))
      // 404 después de un intento: el vínculo ya no está (la baja anterior se guardó).
      if (!r.ok && !(r.status === 404 && leaveOp.current)) throw Error(d.error || t("personActions.leaveError"))
      window.location.assign("/cuidado")
    } catch (e) {
      setLeaveError(e instanceof TypeError ? t("personActions.leaveUnconfirmed") : (e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap gap-x-2">
      <button
        type="button"
        className="cuidado-btn-ghost -ml-3 text-[0.9375rem]"
        disabled={!profile.data}
        onClick={(e) => {
          opener.current = e.currentTarget
          setV({ alias: current?.alias ?? "", relacion: current?.relacion ?? "" })
          const actuales = propia ? { name: patient.name, birthDate: patient.birthDate ?? "", conditions: patient.person?.conditions ?? [], conditionOther: patient.person?.conditionOther ?? "" } : null
          original.current = JSON.stringify(actuales)
          setDatos(actuales)
          editOp.current = null
          setError("")
          setEdit(true)
        }}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        {t("personActions.edit", { name: first })}
      </button>
      {patient.role === "caregiver" && (
        <button
          type="button"
          className="cuidado-btn-ghost text-[0.9375rem] !text-care-danger-ink hover:!bg-care-danger-soft"
          onClick={(e) => {
            opener.current = e.currentTarget
            setLeaveError("")
            setLeave(true)
          }}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          {t("personActions.leave", { name: first })}
        </button>
      )}
      <Dialog.Root open={edit} onOpenChange={(o) => !busy && setEdit(o)}>
        <Dialog.Portal>
          <Dialog.Overlay className={overlay} />
          <Dialog.Content className={dialog} onCloseAutoFocus={focusBack} aria-describedby="pa-edit-desc">
            <Dialog.Title className="text-[1.375rem]">{t("personActions.edit", { name: first })}</Dialog.Title>
            <Dialog.Description id="pa-edit-desc" className="mt-2 text-[0.9375rem] text-care-muted">
              {propia ? t("personActions.editOwn") : t("personActions.editHospital", { place: lugarDe(patient, tw) })}
            </Dialog.Description>
            <form
              className="mt-4 max-h-[60vh] space-y-4 overflow-y-auto pr-1"
              onSubmit={(e) => {
                e.preventDefault()
                void saveAlias()
              }}
            >
              {propia && datos && (
                <fieldset className="space-y-4 rounded-2xl border border-care-line p-4">
                  <legend className="px-1 font-medium">{t("personActions.theirData")}</legend>
                  <PersonaCampos
                    id="pa-datos"
                    v={datos}
                    disabled={busy}
                    onChange={(d) => {
                      editOp.current = null
                      setDatos(d)
                    }}
                  />
                </fieldset>
              )}
              <div>
                <label className="cuidado-label" htmlFor="pa-alias">
                  {t("personActions.alias")}
                </label>
                <input id="pa-alias" className="cuidado-field" maxLength={40} placeholder={t("personActions.aliasPlaceholder")} value={v.alias} onChange={(e) => setV((x) => ({ ...x, alias: e.target.value }))} />
              </div>
              <div>
                <label className="cuidado-label" htmlFor="pa-rel">
                  {t("personActions.relation")}
                </label>
                <input id="pa-rel" className="cuidado-field" maxLength={60} placeholder={t("personActions.relationPlaceholder")} value={v.relacion} onChange={(e) => setV((x) => ({ ...x, relacion: e.target.value }))} />
              </div>
              {error && (
                <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
                  {error}
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button className="cuidado-btn sm:flex-1" disabled={busy}>
                  {busy ? t("personActions.saving") : t("personActions.save")}
                </button>
                <Dialog.Close className="cuidado-btn-outline" disabled={busy}>
                  {t("personActions.cancel")}
                </Dialog.Close>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <AlertDialog.Root open={leave} onOpenChange={(o) => !busy && setLeave(o)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className={overlay} />
          <AlertDialog.Content className={dialog} onCloseAutoFocus={focusBack}>
            <AlertDialog.Title className="text-[1.375rem]">{t("personActions.leaveTitle", { name: first })}</AlertDialog.Title>
            <AlertDialog.Description asChild>
              <div className="mt-3 space-y-2 text-[0.9375rem] text-care-muted">
                <p>{t("personActions.leaveBody", { name: first })}</p>
                {propia ? (
                  <>
                    <p>{t("personActions.leaveKeptOwn")}</p>
                    <p>{t("personActions.leaveReturnOwn")}</p>
                  </>
                ) : (
                  <>
                    <p>{t("personActions.leaveKeptHospital", { place: lugarDe(patient, tw) })}</p>
                    <p>{t("personActions.leaveReturnHospital")}</p>
                  </>
                )}
              </div>
            </AlertDialog.Description>
            {leaveError && (
              <p role="alert" className="mt-3 rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
                {leaveError}
              </p>
            )}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="cuidado-btn sm:flex-1 !bg-none !bg-care-danger-ink" disabled={busy} onClick={() => void confirmLeave()}>
                {busy ? t("personActions.confirming") : leaveError ? t("personActions.retry") : t("personActions.confirmLeave")}
              </button>
              <AlertDialog.Cancel className="cuidado-btn-outline" disabled={busy}>
                {t("personActions.cancel")}
              </AlertDialog.Cancel>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  )
}
