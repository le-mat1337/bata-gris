import { type NextRequest, NextResponse } from "next/server"
import { createPatientRecord, getAllPatients } from "@/lib/firebase-operations"

export async function POST(request: NextRequest) {
  try {
    const patientData = await request.json()

    const result = await createPatientRecord(patientData)

    if (result.success) {
      return NextResponse.json({
        success: true,
        recordId: result.id,
        message: "Historia clínica guardada exitosamente en Firebase",
      })
    } else {
      throw new Error("Error al guardar en Firebase")
    }
  } catch (error) {
    console.error("Error saving patient record:", error)
    return NextResponse.json({ error: "Error saving patient record to Firebase" }, { status: 500 })
  }
}

export async function GET() {
  try {
    const result = await getAllPatients()

    if (result.success) {
      return NextResponse.json(result.data)
    } else {
      throw new Error("Error al obtener pacientes")
    }
  } catch (error) {
    console.error("Error fetching patients:", error)
    return NextResponse.json({ error: "Error fetching patients from Firebase" }, { status: 500 })
  }
}
