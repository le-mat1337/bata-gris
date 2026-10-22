"use client"

import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { CircleAlert, LogOut } from "lucide-react"
import { BrandMark } from "@/components/layout/brand-mark"

/**
 * Error al salir del lado médico (mockup 02): con marca, explicación y reintento. Nunca se
 * muestra como éxito (C-11). «Volver a BataGris» cierra el aviso y deja la página como estaba.
 */
export function LogoutError({ localStopped, onClose }: { localStopped: boolean; onClose: () => void }) {
  return (
    <AlertDialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className="auth-surface fixed inset-0 z-[100]" />
        <AlertDialogPrimitive.Content className="fixed inset-0 z-[101] flex items-start justify-center overflow-y-auto px-4 py-10 focus:outline-none sm:items-center sm:py-16">
          <div className="w-full max-w-[440px] rounded-card border-t-4 border-brand bg-surface p-6 shadow-overlay sm:p-8">
            <BrandMark className="mb-6" />
            <div className="space-y-5">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger-ink">
                <CircleAlert className="size-[1.125rem]" aria-hidden="true" />
              </span>
              <div className="space-y-2">
                <AlertDialogPrimitive.Title className="text-title-sm">No pudimos cerrar la sesión</AlertDialogPrimitive.Title>
                <AlertDialogPrimitive.Description className="text-body text-ink-muted">
                  {localStopped
                    ? "Ya se detuvieron los avisos en este navegador, pero no pudimos comprobar el cierre de la sesión. Revisá la conexión y volvé a intentar."
                    : "Revisá la conexión y volvé a intentar. Hasta que se cierre, los avisos de este navegador pueden seguir apareciendo."}
                </AlertDialogPrimitive.Description>
              </div>
              {/* Botón común (no Action): cerrar el diálogo antes de enviar desconectaría el formulario. */}
              <form action="/logout" method="post">
                <button
                  type="submit"
                  className="ui-button button-solid tone-brand inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control px-4 text-body font-semibold"
                >
                  <LogOut className="size-[1.125rem]" aria-hidden="true" />
                  Volver a intentar
                </button>
              </form>
              <AlertDialogPrimitive.Cancel className="inline-flex min-h-11 items-center rounded-control text-body-sm font-semibold text-brand-ink hover:underline">
                Volver a BataGris
              </AlertDialogPrimitive.Cancel>
            </div>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}
