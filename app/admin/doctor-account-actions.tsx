"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  createPasswordResetAction,
  deactivateDoctorAction,
  reactivateDoctorAction,
  updateDoctorProfileAction,
} from "./actions"
import {
  editDoctorFormInitialState,
  resetFormInitialState,
  type EditDoctorFormState,
  type ResetFormState,
} from "./form-state"

/**
 * Acciones de cuenta por médico en el panel /admin: resetear contraseña (link de
 * un solo uso, mostrado una sola vez en el resultado de la action), editar perfil
 * profesional (nombre + matrícula) y desactivar/reactivar (baja lógica; nunca
 * borrado). Toda la autorización ocurre server-side en las actions.
 */
export function DoctorAccountActions({
  doctor,
}: {
  doctor: { id: string; name: string; licenseNumber: string; deactivated: boolean }
}) {
  const [resetState, resetAction, resetPending] = useActionState<ResetFormState, FormData>(
    createPasswordResetAction,
    resetFormInitialState,
  )
  const [editState, editAction, editPending] = useActionState<EditDoctorFormState, FormData>(
    updateDoctorProfileAction,
    editDoctorFormInitialState,
  )

  return (
    <details className="text-left">
      <summary className="cursor-pointer text-sm text-slate-600 hover:text-slate-900">
        Gestionar
      </summary>
      <div className="mt-3 space-y-4 rounded-md border bg-slate-50/60 p-3">
        {/* Reset de contraseña */}
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Contraseña</p>
          {resetState.status === "error" && resetState.message && (
            <Alert className="border-red-200 bg-red-50">
              <AlertDescription className="text-red-800">{resetState.message}</AlertDescription>
            </Alert>
          )}
          {resetState.status === "success" && resetState.resetLink ? (
            <Alert className="border-emerald-200 bg-emerald-50">
              <AlertDescription className="space-y-1 text-emerald-900">
                <span className="block">{resetState.message}</span>
                <code className="block break-all rounded bg-white px-2 py-1 text-xs">
                  {resetState.resetLink}
                </code>
              </AlertDescription>
            </Alert>
          ) : (
            <form action={resetAction}>
              <input type="hidden" name="doctorId" value={doctor.id} />
              <Button type="submit" variant="outline" size="sm" disabled={resetPending || doctor.deactivated}>
                {resetPending ? "Generando…" : "Resetear contraseña"}
              </Button>
              {doctor.deactivated && (
                <p className="mt-1 text-xs text-slate-500">Cuenta desactivada: reactivá antes de resetear.</p>
              )}
            </form>
          )}
        </div>

        {/* Edición de perfil profesional */}
        <form action={editAction} className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Perfil profesional</p>
          {editState.status !== "idle" && editState.message && (
            <Alert
              className={
                editState.status === "success"
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-red-200 bg-red-50"
              }
            >
              <AlertDescription
                className={editState.status === "success" ? "text-emerald-900" : "text-red-800"}
              >
                {editState.message}
              </AlertDescription>
            </Alert>
          )}
          <input type="hidden" name="doctorId" value={doctor.id} />
          <div className="space-y-1">
            <Label htmlFor={`name-${doctor.id}`}>Nombre</Label>
            <Input id={`name-${doctor.id}`} name="name" defaultValue={doctor.name} required minLength={2} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`license-${doctor.id}`}>Matrícula</Label>
            <Input
              id={`license-${doctor.id}`}
              name="licenseNumber"
              defaultValue={doctor.licenseNumber}
              required
              minLength={2}
            />
          </div>
          <Button tone="success" type="submit" variant="outline" size="sm" disabled={editPending}>
            {editPending ? "Guardando…" : "Guardar cambios"}
          </Button>
        </form>

        {/* Baja lógica / reactivación */}
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Estado de la cuenta</p>
          {doctor.deactivated ? (
            <form action={reactivateDoctorAction}>
              <input type="hidden" name="doctorId" value={doctor.id} />
              <Button type="submit" variant="outline" size="sm">
                Reactivar cuenta
              </Button>
            </form>
          ) : (
            <form action={deactivateDoctorAction}>
              <input type="hidden" name="doctorId" value={doctor.id} />
              <Button type="submit" variant="destructive" size="sm">
                Desactivar cuenta
              </Button>
              <p className="mt-1 text-xs text-slate-500">
                Bloquea el acceso sin borrar datos. Reversible en cualquier momento.
              </p>
            </form>
          )}
        </div>
      </div>
    </details>
  )
}
