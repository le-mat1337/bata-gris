"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { User } from "lucide-react"

interface PatientDetailsCardProps {
  patientData: any
  handleInputChange: (field: string, value: string | number) => void
}

export function PatientDetailsCard({ patientData, handleInputChange }: PatientDetailsCardProps) {
  return (
    <Card className="h-full flex flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-blue-900">
          <User className="h-5 w-5" />
          Datos del Paciente
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-grow space-y-4">
        {/* Datos Personales */}
        <div className="grid gap-4">
          <div>
            <Label htmlFor="nombreApellido">Nombre y Apellido</Label>
            <Input
              id="nombreApellido"
              value={patientData.nombreApellido}
              onChange={(e) => handleInputChange("nombreApellido", e.target.value)}
              placeholder="Nombre completo del paciente"
            />
          </div>
          <div>
            <Label htmlFor="pteid">DNI</Label>
            <Input
              id="pteid"
              value={patientData.pteid}
              onChange={(e) => handleInputChange("pteid", e.target.value)}
              placeholder="Número de documento"
            />
          </div>
          <div>
            <Label htmlFor="edad">Edad</Label>
            <Input
              id="edad"
              type="number"
              value={patientData.edad}
              onChange={(e) => handleInputChange("edad", Number.parseInt(e.target.value) || 0)}
              placeholder="Edad"
            />
          </div>
          <div>
            <Label htmlFor="fechaNacimiento">Fecha de Nacimiento</Label>
            <Input
              id="fechaNacimiento"
              value={patientData.fechaNacimiento}
              onChange={(e) => handleInputChange("fechaNacimiento", e.target.value)}
              placeholder="DD-MM-AA"
            />
          </div>
          <div>
            <Label htmlFor="genero">Género</Label>
            <Select value={patientData.genero} onValueChange={(value) => handleInputChange("genero", value)}>
              <SelectTrigger>
                <SelectValue placeholder="Seleccionar género" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="M">Masculino</SelectItem>
                <SelectItem value="F">Femenino</SelectItem>
                <SelectItem value="X">Otro</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="nacionalidad">Nacionalidad</Label>
            <Input
              id="nacionalidad"
              value={patientData.nacionalidad}
              onChange={(e) => handleInputChange("nacionalidad", e.target.value)}
              placeholder="Nacionalidad"
            />
          </div>
        </div>

        <Separator />

        {/* Datos de Contacto */}
        <h3 className="text-md font-semibold mb-2 text-blue-800">Datos de Contacto</h3>
        <div className="grid gap-4">
          <div>
            <Label htmlFor="Domicilio">Domicilio</Label>
            <Input
              id="Domicilio"
              value={patientData.Domicilio}
              onChange={(e) => handleInputChange("Domicilio", e.target.value)}
              placeholder="Dirección completa"
            />
          </div>
          <div>
            <Label htmlFor="Telefono">Teléfono</Label>
            <Input
              id="Telefono"
              value={patientData.Telefono}
              onChange={(e) => handleInputChange("Telefono", e.target.value)}
              placeholder="Número de teléfono"
            />
          </div>
          <div>
            <Label htmlFor="Email">Email</Label>
            <Input
              id="Email"
              type="email"
              value={patientData.Email}
              onChange={(e) => handleInputChange("Email", e.target.value)}
              placeholder="Correo electrónico"
            />
          </div>
          <div>
            <Label htmlFor="cobertura">Cobertura Médica</Label>
            <Input
              id="cobertura"
              value={patientData.cobertura}
              onChange={(e) => handleInputChange("cobertura", e.target.value)}
              placeholder="Obra social o prepaga"
            />
          </div>
        </div>

        <Separator />

        {/* Persona a Cargo */}
        <h3 className="text-md font-semibold mb-2 text-blue-800">Persona a Cargo</h3>
        <div className="grid gap-4">
          <div>
            <Label htmlFor="personaCargo">Nombre</Label>
            <Input
              id="personaCargo"
              value={patientData["Persona a cargo"]}
              onChange={(e) => handleInputChange("Persona a cargo", e.target.value)}
              placeholder="Nombre de la persona responsable"
            />
          </div>
          <div>
            <Label htmlFor="telefonoPersonaCargo">Teléfono</Label>
            <Input
              id="telefonoPersonaCargo"
              value={patientData["Telefono de Persona a cargo"]}
              onChange={(e) => handleInputChange("Telefono de Persona a cargo", e.target.value)}
              placeholder="Teléfono de contacto"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
