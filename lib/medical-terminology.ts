// i18n-ignore-file: diccionario de español sin uso (no se importa en ningún lado); no es texto de interfaz.
// Diccionario de conversión de terminología coloquial a médica
export const medicalTerminologyDict = {
  // Dolor y molestias
  "dolor de panza": "dolor abdominal",
  "dolor de barriga": "dolor abdominal",
  "dolor de estómago": "dolor epigástrico",
  "dolor de cabeza": "cefalea",
  "dolor de muelas": "odontalgia",
  "dolor de garganta": "odinofagia",
  "dolor de espalda": "dorsalgia",
  "dolor de cintura": "lumbalgia",
  "dolor de pecho": "dolor torácico",
  "dolor de corazón": "precordialgia",

  // Síntomas gastrointestinales
  acidez: "pirosis",
  agruras: "pirosis",
  eructos: "eructación",
  gases: "meteorismo",
  hinchazón: "distensión abdominal",
  retortijones: "cólicos abdominales",
  diarrea: "diarrea",
  estreñimiento: "constipación",
  constipado: "constipación",

  // Síntomas respiratorios
  "falta de aire": "disnea",
  ahogo: "disnea",
  "silbido en el pecho": "sibilancias",
  flemas: "expectoración",
  catarro: "rinorrea",
  mocos: "rinorrea",
  "tos seca": "tos no productiva",
  "tos con flemas": "tos productiva",

  // Síntomas neurológicos
  mareos: "vértigo",
  vahídos: "vértigo",
  desmayo: "síncope",
  "pérdida de conocimiento": "síncope",
  hormigueo: "parestesias",
  adormecimiento: "parestesias",
  temblor: "temblor",

  // Síntomas cardiovasculares
  palpitaciones: "palpitaciones",
  taquicardia: "taquicardia",
  "presión alta": "hipertensión arterial",
  "presión baja": "hipotensión arterial",
  "hinchazón de piernas": "edema en miembros inferiores",
  "hinchazón de pies": "edema podálico",

  // Síntomas genitourinarios
  "ardor al orinar": "disuria",
  "ganas de orinar": "polaquiuria",
  "orina mucho": "poliuria",
  "no puede orinar": "retención urinaria",
  "sangre en orina": "hematuria",

  // Síntomas generales
  cansancio: "astenia",
  debilidad: "astenia",
  "falta de fuerzas": "astenia",
  "pérdida de peso": "adelgazamiento",
  "aumento de peso": "incremento ponderal",
  fiebre: "hipertermia",
  escalofríos: "escalofríos",
  sudoración: "diaforesis",
  "sudores nocturnos": "diaforesis nocturna",

  // Síntomas dermatológicos
  sarpullido: "exantema",
  granitos: "pápulas",
  manchas: "máculas",
  picazón: "prurito",
  comezón: "prurito",
  roncha: "urticaria",

  // Síntomas musculoesqueléticos
  "dolor de huesos": "dolor óseo",
  "dolor de articulaciones": "artralgia",
  "hinchazón de articulaciones": "artritis",
  rigidez: "rigidez articular",
  calambres: "espasmos musculares",

  // Síntomas oftalmológicos
  "vista borrosa": "visión borrosa",
  "no ve bien": "disminución de la agudeza visual",
  "ve doble": "diplopía",
  lagrimeo: "epífora",

  // Síntomas otorrinolaringológicos
  "zumbido en oídos": "tinnitus",
  "dolor de oído": "otalgia",
  "no oye bien": "hipoacusia",
  "congestión nasal": "obstrucción nasal",

  // Términos anatómicos
  panza: "abdomen",
  barriga: "abdomen",
  estómago: "epigastrio",
  pecho: "tórax",
  espalda: "dorso",
  cintura: "región lumbar",
  cuello: "región cervical",
}

// Función para convertir texto coloquial a terminología médica
export function convertToMedicalTerminology(text: string): {
  originalText: string
  convertedText: string
  conversions: Array<{ original: string; medical: string }>
} {
  let convertedText = text
  const conversions: Array<{ original: string; medical: string }> = []

  // Ordenar términos por longitud (más largos primero) para evitar conversiones parciales
  const sortedTerms = Object.keys(medicalTerminologyDict).sort((a, b) => b.length - a.length)

  for (const colloquialTerm of sortedTerms) {
    const medicalTerm = medicalTerminologyDict[colloquialTerm as keyof typeof medicalTerminologyDict]
    // Ajuste en la expresión regular para manejar puntuación o fin de cadena
    const regex = new RegExp(`\\b${colloquialTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[.,!?;:]|\\s|$)`, "gi")

    if (regex.test(convertedText)) {
      convertedText = convertedText.replace(regex, medicalTerm)
      conversions.push({
        original: colloquialTerm,
        medical: medicalTerm,
      })
    }
  }

  return {
    originalText: text,
    convertedText,
    conversions,
  }
}

// Función para extraer síntomas con terminología médica
export function extractMedicalSymptoms(text: string) {
  const conversion = convertToMedicalTerminology(text)
  const symptoms: Array<{
    symptom: string
    originalTerm?: string
    medicalTerm: string
    severity?: string
    duration?: string
  }> = []

  // Patrones para detectar síntomas con intensidad y duración
  const symptomPatterns = [
    /(?:presenta|tiene|siente|refiere)\s+(.+?)(?:\s+(?:desde|hace|por)\s+(.+?))?(?:\s+(?:leve|moderado|intenso|severo))?/gi,
    /(.+?)\s+(?:desde|hace|por)\s+(.+)/gi,
    /(dolor|molestia|ardor|picazón|hinchazón|inflamación)\s+(.+)/gi,
  ]

  for (const pattern of symptomPatterns) {
    let match
    while ((match = pattern.exec(conversion.convertedText)) !== null) {
      const symptomText = match[1]?.trim()
      const duration = match[2]?.trim()

      if (symptomText && symptomText.length > 2) {
        // Buscar si este síntoma fue convertido
        const originalConversion = conversion.conversions.find((conv) =>
          symptomText.toLowerCase().includes(conv.medical.toLowerCase()),
        )

        symptoms.push({
          symptom: symptomText,
          originalTerm: originalConversion?.original,
          medicalTerm: originalConversion?.medical || symptomText,
          duration: duration,
        })
      }
    }
  }

  return {
    symptoms,
    conversions: conversion.conversions,
    convertedText: conversion.convertedText,
  }
}

// Función para validar terminología médica
export function validateMedicalTerminology(text: string): {
  isValid: boolean
  suggestions: string[]
  colloquialTermsFound: string[]
} {
  const colloquialTermsFound: string[] = []
  const suggestions: string[] = []

  for (const [colloquial, medical] of Object.entries(medicalTerminologyDict)) {
    const regex = new RegExp(`\\b${colloquial.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi")
    if (regex.test(text)) {
      colloquialTermsFound.push(colloquial)
      suggestions.push(`"${colloquial}" → "${medical}"`)
    }
  }

  return {
    isValid: colloquialTermsFound.length === 0,
    suggestions,
    colloquialTermsFound,
  }
}
