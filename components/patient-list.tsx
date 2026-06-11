"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Search, User, Calendar } from "lucide-react"
import type { ConsultationListItem } from "@/lib/consultations/types"

const STATUS_LABELS: Record<ConsultationListItem["status"], string> = {
  draft: "Borrador",
  transcribed: "Transcripta",
  ai_generated: "IA generada — requiere validación",
  validated: "Validada",
}

const SEX_LABELS: Record<string, string> = {
  M: "Masculino",
  F: "Femenino",
  X: "Otro",
  unknown: "No informado",
}

export function PatientList() {
  const [consultations, setConsultations] = useState<ConsultationListItem[]>([])
  const [filtered, setFiltered] = useState<ConsultationListItem[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [isLoading, setIsLoading] = useState(true)

  const loadConsultations = async () => {
    setIsLoading(true)
    try {
      const response = await fetch("/api/consultations")
      if (!response.ok) throw new Error("Error al cargar")
      const data = await response.json()
      const items: ConsultationListItem[] = data.consultations ?? []
      setConsultations(items)
      setFiltered(items)
    } catch {
      setConsultations([])
      setFiltered([])
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadConsultations()
  }, [])

  useEffect(() => {
    if (searchTerm.trim() === "") {
      setFiltered(consultations)
    } else {
      const term = searchTerm.toLowerCase()
      setFiltered(
        consultations.filter(
          (c) =>
            c.patient?.full_name?.toLowerCase().includes(term) ||
            c.patient?.dni?.includes(searchTerm) ||
            c.structured_data?.motivoConsulta?.toLowerCase().includes(term),
        ),
      )
    }
  }, [searchTerm, consultations])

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
      <Card className="w-full max-w-6xl mx-auto">
        <CardContent className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Cargando consultas...</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Búsqueda */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            Buscar Consultas
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4">
            <Input
              placeholder="Buscar por nombre, DNI o motivo de consulta..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1"
            />
            <Button onClick={loadConsultations} variant="outline">
              Actualizar
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Lista de consultas */}
      <div className="grid gap-4">
        {filtered.length === 0 ? (
          <Card>
            <CardContent className="text-center py-12">
              <User className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">
                {searchTerm ? "No se encontraron consultas con ese criterio" : "No hay consultas registradas"}
              </p>
            </CardContent>
          </Card>
        ) : (
          filtered.map((consultation) => {
            const patient = consultation.patient
            const clinical = consultation.structured_data ?? ({} as ConsultationListItem["structured_data"])
            return (
              <Card key={consultation.id} className="hover:shadow-md transition-shadow">
                <CardContent className="pt-6">
                  <div className="grid md:grid-cols-3 gap-4">
                    <div>
                      <h3 className="font-semibold text-lg flex items-center gap-2">
                        <User className="h-4 w-4" />
                        {patient?.full_name || "Paciente sin identificar"}
                      </h3>
                      <p className="text-sm text-gray-600">DNI: {patient?.dni || "No informado"}</p>
                      <p className="text-sm text-gray-600">
                        {patient?.age != null ? `${patient.age} años` : "Edad no informada"} -{" "}
                        {SEX_LABELS[patient?.sex ?? "unknown"] ?? "No informado"}
                      </p>
                    </div>

                    <div>
                      <div className="mb-2">
                        <Badge variant="outline" className="mb-1">
                          {patient?.coverage || "Sin cobertura informada"}
                        </Badge>
                      </div>
                      <p className="text-sm">
                        <strong>Motivo:</strong> {clinical.motivoConsulta || "—"}
                      </p>
                      <p className="text-sm">
                        <strong>Síntomas:</strong> {clinical.sintomas || "—"}
                      </p>
                      {clinical.diagnosticoPresuntivo && (
                        <p className="text-sm">
                          <strong>Diagnóstico presuntivo:</strong> {clinical.diagnosticoPresuntivo}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1 mb-2">
                        <Calendar className="h-4 w-4 text-gray-400" />
                        <span className="text-sm text-gray-600">{formatDate(consultation.created_at)}</span>
                      </div>
                      <Badge variant="secondary">{STATUS_LABELS[consultation.status] ?? consultation.status}</Badge>
                    </div>
                  </div>

                  {(clinical.alergias || clinical.antecedentesFamiliares || clinical.habitosToxicos) && (
                    <>
                      <Separator className="my-3" />
                      <div className="grid md:grid-cols-3 gap-4 text-sm">
                        {clinical.alergias && (
                          <div>
                            <strong className={clinical.alergias === "no informa" ? "text-gray-500" : "text-red-600"}>
                              Alergias:
                            </strong>{" "}
                            <span className={clinical.alergias === "no informa" ? "text-gray-500 italic" : ""}>
                              {clinical.alergias}
                            </span>
                          </div>
                        )}
                        {clinical.antecedentesFamiliares && (
                          <div>
                            <strong className="text-orange-600">Antec. Familiares:</strong>{" "}
                            {clinical.antecedentesFamiliares}
                          </div>
                        )}
                        {clinical.habitosToxicos && (
                          <div>
                            <strong
                              className={clinical.habitosToxicos === "no informa" ? "text-gray-500" : "text-purple-600"}
                            >
                              Hábitos:
                            </strong>{" "}
                            <span className={clinical.habitosToxicos === "no informa" ? "text-gray-500 italic" : ""}>
                              {clinical.habitosToxicos}
                            </span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            )
          })
        )}
      </div>

      {/* Estadísticas */}
      <Card>
        <CardHeader>
          <CardTitle>Estadísticas</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold text-blue-600">{consultations.length}</div>
              <div className="text-sm text-gray-600">Total Consultas</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">
                {consultations.filter((c) => c.patient?.sex === "M").length}
              </div>
              <div className="text-sm text-gray-600">Masculino</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-pink-600">
                {consultations.filter((c) => c.patient?.sex === "F").length}
              </div>
              <div className="text-sm text-gray-600">Femenino</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-purple-600">
                {consultations.filter((c) => c.status === "ai_generated").length}
              </div>
              <div className="text-sm text-gray-600">Pendientes de validación</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
