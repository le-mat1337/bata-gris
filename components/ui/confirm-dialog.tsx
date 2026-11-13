"use client"

import { useSyncExternalStore } from "react"
import { useTranslations } from "next-intl"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { UITone } from "@/lib/ui-tones"

type ConfirmOptions = { title: string; description?: string; confirmLabel: string; cancelLabel?: string; tone?: UITone }
type ConfirmRequest = ConfirmOptions & { resolve: (ok: boolean) => void; origin: HTMLElement | null }

let current: ConfirmRequest | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

/** Reemplaza window.confirm (rework L0): mismo texto, botones que dicen qué hacen y foco que vuelve al origen. */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  current?.resolve(false)
  const origin = typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null
  return new Promise((resolve) => {
    current = { ...options, resolve, origin }
    emit()
  })
}

function settle(ok: boolean) {
  const request = current
  if (!request) return
  current = null
  emit()
  request.resolve(ok)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Se monta una vez en el layout raíz. */
export function ConfirmHost() {
  const request = useSyncExternalStore(subscribe, () => current, () => null)
  const t = useTranslations("common.ui")
  const origin = request?.origin
  return (
    <AlertDialog open={!!request} onOpenChange={(open) => { if (!open) settle(false) }}>
      {request && (
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            if (origin?.isConnected) {
              event.preventDefault()
              origin.focus()
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{request.title}</AlertDialogTitle>
            {request.description && <AlertDialogDescription>{request.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => settle(false)}>{request.cancelLabel ?? t("cancel")}</AlertDialogCancel>
            <AlertDialogAction tone={request.tone ?? "brand"} onClick={() => settle(true)}>{request.confirmLabel}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  )
}
