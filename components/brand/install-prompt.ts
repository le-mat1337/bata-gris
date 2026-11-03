"use client"

import { useSyncExternalStore } from "react"

// El navegador ofrece instalar una sola vez por carga, apenas se cumplen sus condiciones, a veces antes de que React
// termine de hidratar. Por eso el evento se escucha al cargar este módulo (lo importa la capa raíz) y se guarda.
// No se llama preventDefault: Chrome conserva su propia sugerencia de instalación.
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }> }

let saved: PromptEvent | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    saved = event as PromptEvent
    emit()
  })
  window.addEventListener("appinstalled", () => {
    saved = null
    emit()
  })
}

/** Se monta en la capa raíz para que el registro de arriba exista en todas las páginas. */
export function InstallPromptListener() {
  return null
}

/** Abre el diálogo nativo con el evento guardado. Cada evento sirve una sola vez. */
async function prompt(): Promise<"accepted" | "dismissed" | null> {
  const event = saved
  if (!event) return null
  saved = null
  emit()
  await event.prompt()
  return (await event.userChoice).outcome
}

export function useInstallPrompt() {
  const canPrompt = useSyncExternalStore(subscribe, () => saved !== null, () => false)
  return { canPrompt, prompt }
}
