// Exclusivamente ficticio. No describe una persona ni requiere proveedor de IA.
export const fixture = {
  structuredData: {
    ...Object.fromEntries(["motivoConsulta", "sintomas", "alergias", "medicacionActual", "antecedentesPersonales", "antecedentesFamiliares", "antecedentesQuirurgicos", "habitosToxicos", "signosVitales"].map(k => [k, { estado: "no_informado" }])),
    datosContextuales: { edadMencionada: null, generoMencionado: null, embarazoMencionado: "no_informado" },
  },
  analysis: {
    resumenClinico: "Caso ficticio UX04B para verificar recuperación.",
    triage: { nivel: "bajo", scoreNumerico: 1, fundamento: "Fixture ficticio, sin evaluación clínica", redFlags: ["Alerta ficticia"], esOrientativo: true },
    diagnosticosDiferenciales: [{ nombre: "Diferencial ficticio", probabilidad: "baja", cie10: "Z00", fundamento: "Caso sintético", evidenciaAFavor: ["Ejemplo"], evidenciaEnContra: ["Faltan datos"] }],
    pautasAlarma: ["Pauta ficticia"], preguntasFaltantes: ["Información faltante ficticia"], sugerenciasMedicas: [],
    limitaciones: ["Fixture de interfaz sin evaluación de personas"], disclaimer: "Orientativo. Requiere validación médica.",
  },
  metadata: { promptVersion: "clinical-analysis.v2", modelUsed: "fixture-local-ux04b" },
}
