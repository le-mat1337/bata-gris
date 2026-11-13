"use client"
import { useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { Plus } from "lucide-react"
import { Button, type ButtonProps } from "@/components/ui/button"
import { useWorkProtection } from "@/components/consultations/work-protection"
import { useConsultationCache, useViewCache } from "./list-memory"

/** Inicia una consulta con un paciente existente. El reintento reutiliza la operación para no duplicarla. */
export function StartPatientConsultation({
  patientId,
  disabled = false,
  onPendingChange,
  variant = "default",
  tone,
  className,
  id,
  children,
}: {
  patientId: string
  disabled?: boolean
  onPendingChange?: (pending: boolean) => void
  variant?: ButtonProps["variant"]
  tone?: ButtonProps["tone"]
  className?: string
  id?: string
  children?: ReactNode
}) {
  const t = useTranslations("patients")
  const router = useRouter()
  const viewCache = useViewCache()
  const consultationCache = useConsultationCache()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useWorkProtection(busy && !error)
  const lock = useRef(false)
  const operation = useRef<string | null>(null)
  async function start() {
    if (lock.current || disabled) return
    lock.current = true
    operation.current ??= crypto.randomUUID()
    setBusy(true)
    setError("")
    // Una respuesta perdida igual puede haber creado la consulta.
    for (const entry of viewCache.values()) entry.updatedAt = 0
    for (const entry of consultationCache?.values() || []) entry.updatedAt = 0
    onPendingChange?.(true)
    try {
      const r = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: operation.current, patientId }),
        signal: AbortSignal.timeout(20000),
      })
      const data = await r.json()
      if (!r.ok || typeof data?.consultationId !== "string" || !data.consultationId) throw new Error()
      router.push(`/consultations/${data.consultationId}`)
    } catch {
      lock.current = false
      setBusy(false)
      onPendingChange?.(false)
      setError(t("start.uncertain"))
    }
  }
  return (
    <div className={className}>
      <Button id={id} type="button" variant={variant} tone={tone} className="w-full" disabled={busy || disabled} onClick={start}>
        {children ?? (
          <>
            <Plus aria-hidden="true" />
            {t("shared.newConsultation")}
          </>
        )}
      </Button>
      {error && (
        <p role="alert" className="mt-1.5 text-body-sm font-medium text-danger-ink">
          {error}
        </p>
      )}
    </div>
  )
}
