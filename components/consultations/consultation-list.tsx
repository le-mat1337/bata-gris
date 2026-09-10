"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { User, Calendar, RefreshCw } from "lucide-react"
import type { ConsultationListItem, ConsultationStatus } from "@/lib/consultations/types"

/**
 * Listado de consultas del médico autenticado (Sesión 5). Muestra solo lo
 * modelado: paciente mínimo, fecha, estado y motivo si existe (consultas
 * legacy). Sin PII extra y sin campos autocompletados por IA.
 */

const STATUS_BADGES: Record<ConsultationStatus, { label: string; className: string }> = {
  draft: { label: "Borrador", className: "bg-slate-100 text-slate-700 border-slate-300" },
  summarized: { label: "Resumen confirmado", className: "bg-teal-50 text-teal-700 border-teal-300" },
  transcribed: { label: "Formato anterior", className: "bg-slate-100 text-slate-600 border-slate-300" },
  ai_generated: { label: "Pendiente de validación", className: "bg-amber-50 text-amber-700 border-amber-300" },
  validated: { label: "Validada", className: "bg-emerald-50 text-emerald-700 border-emerald-300" },
}

export function ConsultationList() {
  const [consultations, setConsultations] = useState<ConsultationListItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [reloadKey, setReloadKey] = useState(0)

  const handleRefresh = () => {
    setIsLoading(true)
    setError(null)
    setReloadKey((key) => key + 1)
  }

  useEffect(() => {
    let cancelled = false
    fetch("/api/consultations")
      .then((response) => {
        if (!response.ok) throw new Error()
        return response.json()
      })
      .then((data) => {
        if (cancelled) return
        setConsultations(data.consultations ?? [])
        setError(null)
      })
      .catch(() => {
        if (cancelled) return
        setConsultations([])
        setError("No se pudieron cargar las consultas")
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const formatDate = (isoDate: string) => {
    try {
      return new Date(isoDate).toLocaleDateString("es-AR", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    } catch {
      return "Fecha inválida"
    }
  }

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-b-2 border-primary" />
          <p className="text-gray-500">Cargando consultas...</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">Consultas recientes</h2>
        <Button onClick={handleRefresh} variant="outline" size="sm">
          <RefreshCw className="mr-2 h-4 w-4" />
          Actualizar
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {consultations.length === 0 && !error ? (
        <Card>
          <CardContent className="py-12 text-center">
            <User className="mx-auto mb-4 h-12 w-12 text-gray-400" />
            <p className="text-gray-500">No hay consultas registradas todavía.</p>
          </CardContent>
        </Card>
      ) : (
        consultations.map((consultation) => {
          const badge = STATUS_BADGES[consultation.status] ?? {
            label: consultation.status,
            className: "",
          }
          // motivoConsulta puede ser string (legacy) o CampoClinico (Sesión 6).
          // no_informado / negado_explicitamente no se muestran como motivo.
          const rawMotivo = consultation.structured_data?.motivoConsulta
          const motivo =
            typeof rawMotivo === "string"
              ? rawMotivo
              : rawMotivo?.estado === "informado"
                ? rawMotivo.valor
                : null
          return (
            <Link
              key={consultation.id}
              href={`/consultations/${consultation.id}`}
              className="block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Card className="border-slate-200 transition-shadow hover:shadow-md">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
                  <div>
                    <p className="flex items-center gap-2 font-medium text-gray-900">
                      <User className="h-4 w-4 text-gray-400" />
                      {consultation.patient?.full_name || "Paciente sin identificar"}
                    </p>
                    {motivo && (
                      <p className="mt-1 text-sm text-gray-600">
                        <strong>Motivo:</strong> {motivo}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span className="flex items-center gap-1 text-sm text-gray-500">
                      <Calendar className="h-4 w-4" />
                      {formatDate(consultation.created_at)}
                    </span>
                    {consultation.status === "draft" && (
                      <span className="text-sm font-medium text-primary">Editar o eliminar borrador →</span>
                    )}
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Badge variant="outline" className={badge.className}>
                        {badge.label}
                      </Badge>
                      {consultation.follow_up_required === true && (
                        <Badge variant="outline" className="bg-slate-50 text-slate-600 border-slate-300">
                          Seguimiento
                        </Badge>
                      )}
                      {consultation.interconsultation_decision === "pending" && (
                        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-300">
                          Interconsulta pendiente
                        </Badge>
                      )}
                      {consultation.interconsultation_decision === "accepted" && (
                        <Badge variant="outline" className="bg-teal-50 text-teal-700 border-teal-300">
                          Interconsulta aceptada
                        </Badge>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )
        })
      )}
    </div>
  )
}
