"use client"

import { createContext, useContext, useRef, useState, type ComponentProps, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { PatientSelection } from "./patient-selection"

const NewConsultationContext = createContext<((opener: HTMLButtonElement) => void) | null>(null)

export function NewConsultationProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement | null>(null)
  return (
    <NewConsultationContext.Provider
      value={(element) => {
        opener.current = element
        setOpen(true)
      }}
    >
      {children}
      {open && (
        <PatientSelection
          onClose={() => setOpen(false)}
          returnFocus={() => opener.current?.focus()}
          onStarted={(id) => {
            setOpen(false)
            router.push(`/consultations/${id}`)
          }}
        />
      )}
    </NewConsultationContext.Provider>
  )
}

export function NewConsultationButton({ onClick, ...props }: ComponentProps<typeof Button>) {
  const open = useContext(NewConsultationContext)
  if (!open) throw new Error("NewConsultationButton requires its provider")
  return (
    <Button
      {...props}
      onClick={(event) => {
        onClick?.(event)
        if (!event.defaultPrevented) open(event.currentTarget)
      }}
    />
  )
}
