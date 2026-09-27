"use client"
import { useEffect, useRef, useState } from "react"
import { QuickPatient } from "@/components/patients/quick-patient"
import { PatientDataModal } from "@/components/patients/patient-data-modal"
import { PatientHistoryModal } from "@/components/patients/patient-history-modal"
import { Button } from "@/components/ui/button"
import { useViewCache } from "@/components/patients/list-memory"
import { UserRound } from "lucide-react"

export function PatientWorkspace({
  id,
  day,
  consultationId,
  status,
}: {
  id: string | null
  day: string
  consultationId: string
  status: string
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"read" | "edit" | "history" | null>(null)
  const [revision, setRevision] = useState(0)
  const cache = useViewCache()
  const opener = useRef<HTMLElement | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const element = rail.current
        if (element)
          element.style.setProperty("--patient-top", `${Math.max(16, element.getBoundingClientRect().top)}px`)
      })
    }
    measure()
    window.addEventListener("scroll", measure, { passive: true })
    window.addEventListener("resize", measure)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", measure)
      window.removeEventListener("resize", measure)
    }
  }, [])
  return (
    <aside className="consultation-patient" aria-label="Ficha del paciente">
      <Button
        variant="outline"
        className="w-full xl:hidden"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <UserRound className="mr-2 size-4" />
        Paciente{open ? " · Ocultar ficha" : " · Ver ficha"}
      </Button>
      <div ref={rail} className={`${open ? "flex" : "hidden"} consultation-patient-body xl:flex`}>
        <h2 className="p-4 text-lg font-semibold">Ficha del paciente</h2>
        {id ? (
          <QuickPatient
            key={`${id}:${revision}`}
            id={id}
            day={day}
            timeZone="America/Argentina/Tucuman"
            remember={() => {}}
            starting={false}
            setStarting={() => {}}
            hideStart
            excludeConsultationId={consultationId}
            cacheScope={`${consultationId}:${status}`}
            onOpen={(m, element) => {
              opener.current = element
              setMode(m)
            }}
            revision={revision}
          />
        ) : (
          <p className="p-4 text-sm">
            Paciente sin identificar. Esta consulta no incorpora antecedentes de otras personas.
          </p>
        )}
      </div>
      {id && mode === "history" && (
        <PatientHistoryModal
          id={id}
          onClose={() => setMode(null)}
          returnFocus={() => (document.getElementById(opener.current?.id || "") ?? opener.current)?.focus()}
          remember={() => {}}
        />
      )}
      {id && (mode === "read" || mode === "edit") && (
        <PatientDataModal
          id={id}
          mode={mode}
          day={day}
          onClose={() => setMode(null)}
          returnFocus={() => (document.getElementById(opener.current?.id || "") ?? opener.current)?.focus()}
          onSaved={(patient) => {
            window.dispatchEvent(
              new CustomEvent("batagris:patient-name", { detail: { id, name: patient.full_name } }),
            )
            for (const entry of cache.values()) entry.updatedAt = 0
            setRevision((v) => v + 1)
          }}
        />
      )}
    </aside>
  )
}
