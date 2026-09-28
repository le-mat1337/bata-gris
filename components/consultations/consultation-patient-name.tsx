"use client"
import { useEffect, useState } from "react"

export function ConsultationPatientName({ id, initial }: { id: string | null; initial: string }) {
  const [name, setName] = useState(initial)
  useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; name: string }>).detail
      if (detail.id === id && detail.name) setName(detail.name)
    }
    window.addEventListener("batagris:patient-name", update)
    return () => window.removeEventListener("batagris:patient-name", update)
  }, [id])
  return <>{name}</>
}
