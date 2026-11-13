"use client"

import { useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { MascotaWeb } from "./imagenes"

/** Botón fijo del celular (brief): se oculta cuando el formulario está a la vista, así no lo tapa. */
export function FabWeb({ texto }: { texto: string }) {
  const t = useTranslations("web")
  const [oculto, setOculto] = useState(false)
  useEffect(() => {
    const demo = document.getElementById("demo")
    if (!demo || !("IntersectionObserver" in window)) return
    const observer = new IntersectionObserver(([entrada]) => setOculto(entrada.isIntersecting), { threshold: 0.05 })
    observer.observe(demo)
    return () => observer.disconnect()
  }, [])
  return (
    <aside className="web-fab" aria-label={t("fab")} data-oculto={oculto} aria-hidden={oculto || undefined}>
      <MascotaWeb />
      <a href="#demo" className="web-btn" tabIndex={oculto ? -1 : undefined}>
        {texto}
      </a>
    </aside>
  )
}
