"use client"

import { useEffect, useState } from "react"
import { CONTENIDO } from "@/lib/web/contenido"
import { MascotaWeb } from "./imagenes"

/** Botón fijo del celular (brief): se oculta cuando el formulario está a la vista, así no lo tapa. */
export function FabWeb() {
  const [oculto, setOculto] = useState(false)
  useEffect(() => {
    const demo = document.getElementById("demo")
    if (!demo || !("IntersectionObserver" in window)) return
    const observer = new IntersectionObserver(([entrada]) => setOculto(entrada.isIntersecting), { threshold: 0.05 })
    observer.observe(demo)
    return () => observer.disconnect()
  }, [])
  return (
    <aside className="web-fab" aria-label="Solicitar una demo" data-oculto={oculto} aria-hidden={oculto || undefined}>
      <MascotaWeb />
      <a href="#demo" className="web-btn" tabIndex={oculto ? -1 : undefined}>
        {CONTENIDO.NAV.demo}
      </a>
    </aside>
  )
}
