"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Search, User, Calendar, Phone, FileText } from 'lucide-react'
import { getAllPatients } from "@/lib/firebase-operations"

export function PatientList() {
  const [patients, setPatients] = useState<any[]>([])
  const [filteredPatients, setFilteredPatients] = useState<any[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [isLoading, setIsLoading] = useState(true)

  const loadPatients = async () => {
    setIsLoading(true)
    try {
      const result = await getAllPatients()
      // Añadimos una verificación explícita para result.data
      if (result.success && result.data !== undefined) {
        setPatients(result.data)
        setFilteredPatients(result.data)
      } else {
        // Opcional: manejar el caso de error o datos no definidos si result.success es false
        console.error("Error o datos no definidos al cargar pacientes:", result.error);
        setPatients([]); // Aseguramos que el estado sea un array vacío en caso de error
        setFilteredPatients([]);
      }
    } catch (error) {
      console.error("Error loading patients:", error)
      setPatients([]); // Aseguramos que el estado sea un array vacío en caso de excepción
      setFilteredPatients([]);
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadPatients()
  }, [])

  useEffect(() => {
    if (searchTerm.trim() === "") {
      setFilteredPatients(patients)
    } else {
      const filtered = patients.filter(
        (patient) =>
          patient.nombreApellido?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          patient.pteid?.includes(searchTerm) ||
          patient.motivoConsulta?.toLowerCase().includes(searchTerm.toLowerCase()),
      )
      setFilteredPatients(filtered)
    }
  }, [searchTerm, patients])

  const formatDate = (timestamp: any) => {
    if (!timestamp) return "Fecha no disponible"

    try {
      const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp)
      return date.toLocaleDateString("es-AR", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    } catch (error) {
      return "Fecha inválida"
    }
  }

  if (isLoading) {
    return (
      <Card className="w-full max-w-6xl mx-auto">
        <CardContent className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Cargando pacientes desde Firebase...</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header del doctor */}
      <Card className="bg-blue-50 border-blue-200">
        <CardContent className="pt-6">
          <div className="text-center">
            <h2 className="text-2xl font-bold text-blue-900">Dr. Leandro Balboni</h2>
            <p className="text-blue-700">Matrícula: 680108</p>
            <p className="text-sm text-blue-600 mt-2">Base de datos: Firebase (nam5)</p>
          </div>
        </CardContent>
      </Card>

      {/* Búsqueda */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5" />
            Buscar Pacientes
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
            <Button onClick={loadPatients} variant="outline">
              Actualizar
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Lista de pacientes */}
      <div className="grid gap-4">
        {filteredPatients.length === 0 ? (
          <Card>
            <CardContent className="text-center py-12">
              <User className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">
                {searchTerm ? "No se encontraron pacientes con ese criterio" : "No hay pacientes registrados"}
              </p>
            </CardContent>
          </Card>
        ) : (
          filteredPatients.map((patient) => (
            <Card key={patient.id} className="hover:shadow-md transition-shadow">
              <CardContent className="pt-6">
                <div className="grid md:grid-cols-3 gap-4">
                  <div>
                    <h3 className="font-semibold text-lg flex items-center gap-2">
                      <User className="h-4 w-4" />
                      {patient.nombreApellido}
                    </h3>
                    <p className="text-sm text-gray-600">DNI: {patient.pteid}</p>
                    <p className="text-sm text-gray-600">
                      {patient.edad} años -{" "}
                      {patient.genero === "M" ? "Masculino" : patient.genero === "F" ? "Femenino" : "Otro"}
                    </p>
                    <p className="text-sm text-gray-600">
                      <Phone className="h-3 w-3 inline mr-1" />
                      {patient.Telefono || "Sin teléfono"}
                    </p>
                  </div>

                  <div>
                    <div className="mb-2">
                      <Badge variant="outline" className="mb-1">
                        {patient.cobertura || "Sin cobertura"}
                      </Badge>
                    </div>
                    <p className="text-sm">
                      <strong>Motivo:</strong> {patient.motivoConsulta}
                    </p>
                    <p className="text-sm">
                      <strong>Síntomas:</strong> {patient.sintomas}
                    </p>
                    {patient.diagnosticoPresuntivo && (
                      <p className="text-sm">
                        <strong>Diagnóstico:</strong> {patient.diagnosticoPresuntivo}
                      </p>
                    )}
                    <div className="mb-2">
                      <p className="text-sm">
                        <strong>Alergias:</strong>
                        <span className={patient.alergias === "no informa" ? "text-gray-500 italic" : ""}>
                          {patient.alergias}
                        </span>
                      </p>
                      {patient.medicamentosActuales && (
                        <p className="text-sm">
                          <strong>Medicamentos:</strong>
                          <span className={patient.medicamentosActuales === "no informa" ? "text-gray-500 italic" : ""}>
                            {patient.medicamentosActuales}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="flex items-center justify-end gap-1 mb-2">
                      <Calendar className="h-4 w-4 text-gray-400" />
                      <span className="text-sm text-gray-600">{formatDate(patient.fechaConsulta)}</span>
                    </div>

                    {patient.enfermedadesPreexistentes && (
                      <Badge variant="secondary" className="mb-1">
                        {patient.enfermedadesPreexistentes}
                      </Badge>
                    )}

                    <div className="mt-2">
                      <Button size="sm" variant="outline">
                        <FileText className="h-3 w-3 mr-1" />
                        Ver Historia
                      </Button>
                    </div>
                  </div>
                </div>

                {(patient.alergias || patient.antecedentesFamiliares || patient.habitosToxicos) && (
                  <>
                    <Separator className="my-3" />
                    <div className="grid md:grid-cols-3 gap-4 text-sm">
                      {patient.alergias && (
                        <div>
                          <strong className={patient.alergias === "no informa" ? "text-gray-500" : "text-red-600"}>
                            Alergias:
                          </strong>
                          <span className={patient.alergias === "no informa" ? "text-gray-500 italic" : ""}>
                            {patient.alergias}
                          </span>
                        </div>
                      )}
                      {patient.antecedentesFamiliares && (
                        <div>
                          <strong className="text-orange-600">Antec. Familiares:</strong>{" "}
                          {patient.antecedentesFamiliares}
                        </div>
                      )}
                      {patient.habitosToxicos && (
                        <div>
                          <strong
                            className={patient.habitosToxicos === "no informa" ? "text-gray-500" : "text-purple-600"}
                          >
                            Hábitos:
                          </strong>
                          <span className={patient.habitosToxicos === "no informa" ? "text-gray-500 italic" : ""}>
                            {patient.habitosToxicos}
                          </span>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          ))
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
              <div className="text-2xl font-bold text-blue-600">{patients.length}</div>
              <div className="text-sm text-gray-600">Total Pacientes</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">{patients.filter((p) => p.genero === "M").length}</div>
              <div className="text-sm text-gray-600">Masculino</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-pink-600">{patients.filter((p) => p.genero === "F").length}</div>
              <div className="text-sm text-gray-600">Femenino</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-purple-600">
                {patients.filter((p) => p.cobertura === "OSDE").length}
              </div>
              <div className="text-sm text-gray-600">OSDE</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
