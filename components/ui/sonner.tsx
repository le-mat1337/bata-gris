"use client"

import { Toaster as Sonner } from "sonner"

type ToasterProps = React.ComponentProps<typeof Sonner>

/** Aviso breve del rework L0: solo para éxitos que no requieren acción. Los errores quedan en pantalla
 *  junto a lo que falló, con reintento. Tema claro único del producto. */
const Toaster = ({ ...props }: ToasterProps) => (
  <Sonner
    theme="light"
    position="bottom-right"
    className="toaster group"
    toastOptions={{
      classNames: {
        toast: "group toast group-[.toaster]:rounded-card group-[.toaster]:border-line group-[.toaster]:bg-surface group-[.toaster]:text-ink group-[.toaster]:shadow-overlay group-[.toaster]:font-sans",
        description: "group-[.toast]:text-ink-muted",
        actionButton: "group-[.toast]:bg-brand group-[.toast]:text-white",
        cancelButton: "group-[.toast]:bg-surface-muted group-[.toast]:text-ink-muted",
      },
    }}
    {...props}
  />
)

export { Toaster }
