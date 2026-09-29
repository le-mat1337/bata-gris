"use client"

import { usePathname } from "next/navigation"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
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

const WorkContext = createContext<(key: symbol, active: boolean) => void>(() => {})

/** Solo flags en memoria; nunca copia contenido clínico. Protege enlaces, logout e historial. */
export function WorkProtection({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const entries = useRef(new Set<symbol>())
  const leaving = useRef(false)
  const [pending, setPending] = useState<{ run: () => void } | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const register = useCallback((key: symbol, active: boolean) => {
    if (active) entries.current.add(key)
    else entries.current.delete(key)
  }, [])

  useEffect(() => {
    leaving.current = false
  }, [pathname])

  useEffect(() => {
    const dirty = () => entries.current.size > 0 && !leaving.current
    const ask = (run: () => void) => {
      trigger.current = document.activeElement as HTMLElement | null
      setPending({ run })
    }
    const unload = (event: BeforeUnloadEvent) => {
      if (dirty()) {
        event.preventDefault()
        event.returnValue = ""
      }
    }
    const click = (event: MouseEvent) => {
      if (!dirty() || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return
      const anchor = (event.target as Element).closest<HTMLAnchorElement>("a[href]")
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return
      const target = new URL(anchor.href, location.href)
      if (target.pathname === location.pathname && target.search === location.search && target.hash) return
      event.preventDefault()
      event.stopPropagation()
      ask(() => location.assign(target.href))
    }
    const submit = (event: SubmitEvent) => {
      if (!dirty()) return
      const form = event.target as HTMLFormElement
      if (new URL(form.action, location.href).pathname !== "/logout") return
      event.preventDefault()
      event.stopPropagation()
      const action = form.action
      ask(() => {
        // El menú de cuenta desmonta su formulario al cerrarse.
        const logout = document.createElement("form")
        logout.action = action
        logout.method = "post"
        document.body.appendChild(logout)
        logout.submit()
      })
    }

    // Índices técnicos del historial (sin contenido ni IDs de paciente adicionales).
    // Captura antes del listener del router y restaura la entrada antes de preguntar.
    const originalPush = history.pushState
    const originalReplace = history.replaceState
    let current = Number(history.state?.uxPosition ?? 0)
    originalReplace.call(history, { ...history.state, uxPosition: current }, "")
    history.pushState = function (data, unused, url) {
      current += 1
      originalPush.call(this, { ...data, uxPosition: current }, unused, url)
    }
    history.replaceState = function (data, unused, url) {
      originalReplace.call(this, { ...data, uxPosition: current }, unused, url)
    }
    let restoring = false
    const pop = (event: PopStateEvent) => {
      if (restoring) {
        restoring = false
        event.stopImmediatePropagation()
        return
      }
      const target = Number(event.state?.uxPosition ?? current - 1)
      if (!dirty()) {
        current = target
        return
      }
      const delta = current - target
      if (!delta) return
      event.stopImmediatePropagation()
      restoring = true
      history.go(delta)
      ask(() => history.go(-delta))
    }
    window.addEventListener("beforeunload", unload)
    window.addEventListener("popstate", pop, true)
    document.addEventListener("click", click, true)
    document.addEventListener("submit", submit, true)
    return () => {
      history.pushState = originalPush
      history.replaceState = originalReplace
      window.removeEventListener("beforeunload", unload)
      window.removeEventListener("popstate", pop, true)
      document.removeEventListener("click", click, true)
      document.removeEventListener("submit", submit, true)
    }
  }, [])

  return (
    <WorkContext.Provider value={register}>
      {children}
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            trigger.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>¿Salir y descartar el trabajo temporal?</AlertDialogTitle>
            <AlertDialogDescription>
              El audio, la transcripción, el resumen sin confirmar y los cambios de revisión sin guardar se perderán. Si hay
              una grabación activa, se detendrá. Solo se conserva lo que el servidor confirmó como guardado. Una operación
              enviada puede terminar aunque salgas; al volver se consultará su estado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir trabajando</AlertDialogCancel>
            <AlertDialogAction
              tone="danger"
              onClick={() => {
                leaving.current = true
                window.dispatchEvent(new Event("batagris:leave"))
                pending?.run()
              }}
            >
              Salir y descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkContext.Provider>
  )
}

export function useWorkProtection(active: boolean) {
  const register = useContext(WorkContext)
  const key = useRef(Symbol())
  useEffect(() => {
    const token = key.current
    register(token, active)
    return () => register(token, false)
  }, [active, register])
}
