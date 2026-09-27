"use client"
import { useEffect, useState } from "react"
export function ConsultationStateBadge({
  id,
  initial,
  className,
}: {
  id: string
  initial: string
  className?: string
}) {
  const [label, setLabel] = useState(initial)
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; label: string }>).detail
      if (detail.id === id) setLabel(detail.label)
    }
    window.addEventListener("batagris:consultation-state", listener)
    return () => window.removeEventListener("batagris:consultation-state", listener)
  }, [id])
  return (
    <span
      role="status"
      className={`rounded-full px-3 py-1 ${label.includes("sin guardar") ? "bg-amber-50 text-amber-800" : className}`}
    >
      {label}
    </span>
  )
}
