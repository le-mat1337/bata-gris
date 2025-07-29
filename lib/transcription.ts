import { convertToMedicalTerminology, extractMedicalSymptoms } from "./medical-terminology"

// Define el tipo para un objeto de síntoma individual
interface SymptomObject {
  symptom: string
  originalTerm?: string
  medicalTerm: string
  severity?: string
  duration?: string
}

// Define la estructura de los datos de transcripción estructurados
export interface StructuredTranscriptionData {
  transcripcionOriginal: string
  transcripcionMedica: string
  conversionesTerminologia: Array<{ original: string; medical: string }>
  motivoConsulta: string
  antecedentesPersonales: string
  antecedentesFamiliares: string
  sintomas: SymptomObject[] // Ahora es un array de objetos de síntomas
  examenFisico: string // Se mantiene como string
  alergias: string
  medicamentosActuales: string
  habitosToxicos: string
  antecedentesQuirurgicos: string
  enfermedadesPreexistentes: string // Añadido para extracción
}

export async function transcribeAudio(audioBlob: Blob) {
  const formData = new FormData()
  formData.append("audio", audioBlob, "recording.webm")

  const response = await fetch("/api/transcribe", {
    method: "POST",
    body: formData,
  })

  if (!response.ok) {
    throw new Error("Error transcribing audio")
  }

  return response.json()
}

export function extractMedicalTerms(text: string) {
  const medicalTerms = [
    "dolor",
    "fiebre",
    "náuseas",
    "vómito",
    "diarrea",
    "estreñimiento",
    "cefalea",
    "mareo",
    "fatiga",
    "disnea",
    "tos",
    "expectoración",
    "palpitaciones",
    "edema",
    "hipertensión",
    "diabetes",
    "asma",
    "alergia",
    "medicamento",
    "tratamiento",
    "diagnóstico",
  ]
  const foundTerms = medicalTerms.filter((term) => text.toLowerCase().includes(term.toLowerCase()))
  return foundTerms
}

export function structureTranscription(transcription: string): StructuredTranscriptionData {
  const terminologyConversion = convertToMedicalTerminology(transcription)
  const medicalSymptoms = extractMedicalSymptoms(transcription)

  const lines = terminologyConversion.convertedText
    .split(/[\n.!?]+/)
    .map((line) => line.trim())
    .filter(Boolean) // Split by sentences
  const lowerTranscription = terminologyConversion.convertedText.toLowerCase()

  let motivoConsulta = ""
  let antecedentesPersonales = ""
  let antecedentesFamiliares = ""
  let examenFisico = ""
  let alergias = "no informa"
  let medicamentosActuales = "no informa"
  let habitosToxicos = "no informa"
  let antecedentesQuirurgicos = "no informa"
  let enfermedadesPreexistentes = "no informa"

  // Keywords for specific sections
  const sectionKeywords = {
    antecedentesPersonales: ["antecedentes personales", "historia personal", "historia clínica personal"],
    antecedentesFamiliares: ["antecedentes familiares", "historia familiar", "familiares"],
    examenFisico: ["examen físico", "exploración física", "al examen"],
  }

  // Keywords for specific fields that might appear anywhere
  const fieldKeywords = {
    alergias: ["alergia", "alérgico", "reacción", "intolerancia"],
    medicamentosActuales: ["medicamento", "medicina", "toma", "tratamiento actual", "fármaco"],
    habitosToxicos: ["fuma", "alcohol", "droga", "tabaco", "cigarrillo", "adicción"],
    antecedentesQuirurgicos: ["operación", "cirugía", "intervención", "quirúrgico", "operado"],
    enfermedadesPreexistentes: ["diabetes", "hipertensión", "asma", "cardiopatía", "enfermedad crónica", "padece de"],
  }

  let currentSection: keyof typeof sectionKeywords | "motivoConsulta" | "none" = "motivoConsulta"

  for (const line of lines) {
    const lowerLine = line.toLowerCase()

    // Check for section headers
    if (sectionKeywords.antecedentesPersonales.some((kw) => lowerLine.includes(kw))) {
      currentSection = "antecedentesPersonales"
      continue
    } else if (sectionKeywords.antecedentesFamiliares.some((kw) => lowerLine.includes(kw))) {
      currentSection = "antecedentesFamiliares"
      continue
    } else if (sectionKeywords.examenFisico.some((kw) => lowerLine.includes(kw))) {
      currentSection = "examenFisico"
      continue
    }

    // Check for specific field keywords
    if (fieldKeywords.alergias.some((kw) => lowerLine.includes(kw))) {
      if (lowerLine.includes("no") || lowerLine.includes("niega") || lowerLine.includes("sin")) {
        alergias = "niega alergias"
      } else if (alergias === "no informa" || alergias === "niega alergias") {
        // Only update if not already set or if it was "no informa"
        alergias = line
      } else {
        alergias += " " + line
      }
      continue
    }
    if (fieldKeywords.medicamentosActuales.some((kw) => lowerLine.includes(kw))) {
      if (lowerLine.includes("no") || lowerLine.includes("niega") || lowerLine.includes("sin")) {
        medicamentosActuales = "no informa"
      } else if (medicamentosActuales === "no informa") {
        medicamentosActuales = line
      } else {
        medicamentosActuales += " " + line
      }
      continue
    }
    if (fieldKeywords.habitosToxicos.some((kw) => lowerLine.includes(kw))) {
      if (lowerLine.includes("no") || lowerLine.includes("niega") || lowerLine.includes("sin")) {
        habitosToxicos = "no informa"
      } else if (habitosToxicos === "no informa") {
        habitosToxicos = line
      } else {
        habitosToxicos += " " + line
      }
      continue
    }
    if (fieldKeywords.antecedentesQuirurgicos.some((kw) => lowerLine.includes(kw))) {
      if (lowerLine.includes("no") || lowerLine.includes("niega") || lowerLine.includes("sin")) {
        antecedentesQuirurgicos = "no informa"
      } else if (antecedentesQuirurgicos === "no informa") {
        antecedentesQuirurgicos = line
      } else {
        antecedentesQuirurgicos += " " + line
      }
      continue
    }
    if (fieldKeywords.enfermedadesPreexistentes.some((kw) => lowerLine.includes(kw))) {
      if (lowerLine.includes("no") || lowerLine.includes("niega") || lowerLine.includes("sin")) {
        enfermedadesPreexistentes = "no informa"
      } else if (enfermedadesPreexistentes === "no informa") {
        enfermedadesPreexistentes = line
      } else {
        enfermedadesPreexistentes += " " + line
      }
      continue
    }

    // If not a specific field, append to current section
    if (line.trim()) {
      switch (currentSection) {
        case "motivoConsulta":
          motivoConsulta += line + " "
          break
        case "antecedentesPersonales":
          antecedentesPersonales += line + " "
          break
        case "antecedentesFamiliares":
          antecedentesFamiliares += line + " "
          break
        case "examenFisico":
          examenFisico += line + " "
          break
        default:
          break
      }
    }
  }

  // Clean up and set defaults if still empty
  motivoConsulta = motivoConsulta.trim() || "no especificado"
  antecedentesPersonales = antecedentesPersonales.trim() || "no informa"
  antecedentesFamiliares = antecedentesFamiliares.trim() || "no informa"
  examenFisico = examenFisico.trim() || "no informa"
  alergias = alergias.trim() || "no informa"
  medicamentosActuales = medicamentosActuales.trim() || "no informa"
  habitosToxicos = habitosToxicos.trim() || "no informa"
  antecedentesQuirurgicos = antecedentesQuirurgicos.trim() || "no informa"
  enfermedadesPreexistentes = enfermedadesPreexistentes.trim() || "no informa"

  return {
    transcripcionOriginal: transcription,
    transcripcionMedica: terminologyConversion.convertedText,
    conversionesTerminologia: terminologyConversion.conversions,
    motivoConsulta,
    antecedentesPersonales,
    antecedentesFamiliares,
    sintomas: medicalSymptoms.symptoms, // Asignamos el array de objetos de síntomas directamente
    examenFisico,
    alergias,
    medicamentosActuales,
    habitosToxicos,
    antecedentesQuirurgicos,
    enfermedadesPreexistentes,
  }
}
