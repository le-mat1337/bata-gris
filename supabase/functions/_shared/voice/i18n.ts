// ADR-042: texto que el procesador escribe dentro de un documento clínico guardado. Va en el idioma de la consulta
// (voice_sessions.language, fijado al crearla) y no se retraduce después. Los rótulos de pantalla y PDF no salen de
// acá: los arma la interfaz con sus mensajes. El texto en español es el de siempre, carácter por carácter.
export const VOICE_LANGUAGES = ["es", "en"] as const
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]

const documentText = {
  es: {
    insufficientInformation: "Información insuficiente",
    omittedMedicationOptions: "Se omitieron opciones farmacológicas sin referencias comprobables o con posología generada.",
  },
  en: {
    insufficientInformation: "Insufficient information",
    omittedMedicationOptions: "Medication options were omitted because they lacked verifiable references or included generated dosage.",
  },
} as const satisfies Record<VoiceLanguage, Record<string, string>>

export function voiceDocumentText(language: VoiceLanguage) {
  return documentText[language]
}
