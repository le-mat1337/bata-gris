"use client"
import { useRef, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import * as AlertDialog from "@radix-ui/react-alert-dialog"
import { LogOut, Pencil } from "lucide-react"
import type { CarePatientSummary } from "@/lib/care/contracts"
import { personaSchema } from "@/lib/care/quick-items"
import { firstName } from "../proto/people"
import type { PersonalProfileState } from "../proto/profile"
import { useToast } from "../proto/shell"

// CU-10 (feedback de la CEO): «poder editar la información de los familiares, porque tal vez murió y
// puede utilizar otro familiar». La ficha sigue siendo del hospital; cada cuenta elige cómo llama a la
// persona (alias privado) y quien cuida puede dejar de acompañar por su cuenta, sin borrar historia.
const dialog = "cuidado-dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-[460px] -translate-x-1/2 -translate-y-1/2 p-6"
const overlay = "fixed inset-0 z-50 bg-[#211a2e66]"

export function PersonActions({ patient, profile }: { patient: CarePatientSummary; profile: PersonalProfileState }) {
  const toast = useToast()
  const first = firstName(patient.name)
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
    const personas = { ...(profile.data?.personas ?? {}) }
    if (alias) {
      const parsed = personaSchema.safeParse({ alias, relacion: v.relacion.trim() })
      if (!parsed.success) return setError("Usá hasta 40 letras para cómo la llamás y 60 para qué es tuyo.")
      personas[patient.circleId] = parsed.data
    } else delete personas[patient.circleId]
    setBusy(true)
    try {
      await profile.save({ personas })
      toast(alias ? "Guardado. Así la vas a ver vos." : "Volvés a ver el nombre de la ficha")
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
      if (!r.ok && !(r.status === 404 && leaveOp.current)) throw Error(d.error || "No pudimos confirmarlo. Reintentá.")
      window.location.assign("/cuidado")
    } catch (e) {
      setLeaveError(e instanceof TypeError ? "No pudimos confirmarlo. Reintentá: si ya se había guardado, no pasa nada." : (e as Error).message)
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
          setError("")
          setEdit(true)
        }}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        Editar a {first}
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
          Dejar de acompañar a {first}
        </button>
      )}
      <Dialog.Root open={edit} onOpenChange={(o) => !busy && setEdit(o)}>
        <Dialog.Portal>
          <Dialog.Overlay className={overlay} />
          <Dialog.Content className={dialog} onCloseAutoFocus={focusBack} aria-describedby="pa-edit-desc">
            <Dialog.Title className="text-[1.375rem]">Editar a {first}</Dialog.Title>
            <Dialog.Description id="pa-edit-desc" className="mt-2 text-[0.9375rem] text-care-muted">
              Nombre y nacimiento vienen de su ficha en {patient.hospitalName}; si hay un error, pedíselo al hospital. Acá elegís cómo la ves vos: nadie más ve estos datos.
            </Dialog.Description>
            <form
              className="mt-4 space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                void saveAlias()
              }}
            >
              <div>
                <label className="cuidado-label" htmlFor="pa-alias">
                  Cómo la llamás (opcional)
                </label>
                <input id="pa-alias" className="cuidado-field" maxLength={40} placeholder="ej: Mamá, Abuela Sol" value={v.alias} onChange={(e) => setV((x) => ({ ...x, alias: e.target.value }))} />
              </div>
              <div>
                <label className="cuidado-label" htmlFor="pa-rel">
                  Qué es tuyo (opcional)
                </label>
                <input id="pa-rel" className="cuidado-field" maxLength={60} placeholder="ej: mi mamá, mi tía" value={v.relacion} onChange={(e) => setV((x) => ({ ...x, relacion: e.target.value }))} />
              </div>
              {error && (
                <p role="alert" className="rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
                  {error}
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button className="cuidado-btn sm:flex-1" disabled={busy}>
                  {busy ? "Guardando…" : "Guardar"}
                </button>
                <Dialog.Close className="cuidado-btn-outline" disabled={busy}>
                  Cancelar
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
            <AlertDialog.Title className="text-[1.375rem]">¿Dejar de acompañar a {first}?</AlertDialog.Title>
            <AlertDialog.Description asChild>
              <div className="mt-3 space-y-2 text-[0.9375rem] text-care-muted">
                <p>Vas a dejar de ver su medicación, diario, turnos y gastos, y se apagan tus avisos de {first}.</p>
                <p>Lo que cargaste se conserva para quienes siguen cuidando. Su ficha sigue en {patient.hospitalName}.</p>
                <p>Para volver, otra persona del círculo o el hospital tiene que invitarte de nuevo.</p>
              </div>
            </AlertDialog.Description>
            {leaveError && (
              <p role="alert" className="mt-3 rounded-2xl bg-care-danger-soft p-3 text-[0.9375rem]">
                {leaveError}
              </p>
            )}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button type="button" className="cuidado-btn sm:flex-1 !bg-none !bg-care-danger-ink" disabled={busy} onClick={() => void confirmLeave()}>
                {busy ? "Confirmando…" : leaveError ? "Reintentar" : "Sí, dejar de acompañar"}
              </button>
              <AlertDialog.Cancel className="cuidado-btn-outline" disabled={busy}>
                Cancelar
              </AlertDialog.Cancel>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  )
}
