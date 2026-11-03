"use client"

import { useCallback, useRef, useState, useSyncExternalStore } from "react"
import { Download } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { currentIsIos, currentIsStandalone, installMode, type InstallMode } from "@/lib/pwa/platform"
import { cn } from "@/lib/utils"
import { useInstallPrompt } from "./install-prompt"

const noop = () => () => {}
const subscribeDisplayMode = (listener: () => void) => {
  const query = window.matchMedia("(display-mode: standalone)")
  query.addEventListener?.("change", listener)
  return () => query.removeEventListener?.("change", listener)
}

/**
 * Qué ofrecer para instalar (CU-13). En el servidor y en la hidratación es «none», así nunca hay un botón muerto;
 * `start` abre el diálogo nativo o los pasos de Safari.
 */
export function useInstall(): { mode: InstallMode; start: () => void; iosOpen: boolean; setIosOpen: (open: boolean) => void } {
  const { canPrompt, prompt } = useInstallPrompt()
  const ios = useSyncExternalStore(noop, currentIsIos, () => false)
  const standalone = useSyncExternalStore(subscribeDisplayMode, currentIsStandalone, () => false)
  const mode = installMode({ standalone, canPrompt, ios })
  const [iosOpen, setIosOpen] = useState(false)
  const start = useCallback(() => {
    if (mode === "native") void prompt()
    else if (mode === "ios") setIosOpen(true)
  }, [mode, prompt])
  return { mode, start, iosOpen, setIosOpen }
}

/**
 * Pasos para agregar a inicio desde Safari, en iPhone o iPad. Sin `DialogTrigger`, Radix no sabe a dónde volver:
 * `returnFocus` devuelve el foco a quien abrió el diálogo, como en `LogoutDialog`.
 */
export function InstallIosDialog({
  name,
  open,
  onOpenChange,
  className,
  returnFocus,
  avisos = false,
}: {
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
  className?: string
  returnFocus?: () => HTMLElement | null
  /** Solo el cuidado tiene notificaciones: el médico no promete avisos. */
  avisos?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn("max-w-md", className)}
        onCloseAutoFocus={(event) => {
          const el = returnFocus?.()
          if (!el?.isConnected) return
          event.preventDefault()
          el.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="pr-10">Instalar {name} en tu iPhone o iPad</DialogTitle>
          <DialogDescription>Se abre desde su ícono, como cualquier otra{avisos ? ", y te pueden llegar avisos" : ""}.</DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-2 pl-6 text-base">
          <li>Tocá Compartir, el cuadrado con una flecha, en la barra de Safari.</li>
          <li>Elegí «Agregar a inicio».</li>
          <li>Tocá «Agregar» y abrí {name} desde el ícono nuevo.</li>
        </ol>
        {avisos && <p className="text-sm opacity-80">Para recibir avisos hace falta iOS o iPadOS 16.4 o posterior.</p>}
      </DialogContent>
    </Dialog>
  )
}

/** Botón «Instalar …» con su diálogo de iPhone o iPad. No se muestra si no hay forma de instalar. */
export function InstallButton({ name, className, dialogClassName, avisos = false }: { name: string; className?: string; dialogClassName?: string; avisos?: boolean }) {
  const { mode, start, iosOpen, setIosOpen } = useInstall()
  const button = useRef<HTMLButtonElement>(null)
  if (mode === "none") return null
  return (
    <>
      <button ref={button} type="button" className={className} onClick={start}>
        <Download className="h-5 w-5" aria-hidden="true" />
        Instalar {name}
      </button>
      <InstallIosDialog name={name} open={iosOpen} onOpenChange={setIosOpen} className={dialogClassName} returnFocus={() => button.current} avisos={avisos} />
    </>
  )
}
