import { z } from "zod"

// Datos simples del prototipo de la CEO (cuidador.html) que antes vivían en el navegador.
// Se validan acá y en la base (tamaño y tipo); no tienen significado clínico verificado.
const t = (max: number) => z.string().trim().max(max)
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const turnoSchema = z
  .object({
    medico: t(200).min(1),
    especialidad: t(120),
    fecha: day.nullable(),
    hora: time.nullable(),
    realizado: z.boolean().optional(),
    indicaciones: t(2000).optional(),
    telefono: t(60).optional(),
    direccion: t(300).optional(),
  })
  .strict()
export const medicoSchema = z
  .object({ nombre: t(200).min(1), especialidad: t(120), telefono: t(60), mail: t(320), direccion: t(300) })
  .strict()
export const tramiteSchema = z
  .object({
    tipo: z.enum(["tramite", "estudio", "control"]),
    subtipo: t(120),
    indicacion: t(300),
    nombre: t(300),
    fecha: day.nullable(),
    frecuencia: z.enum(["unico", "semanal", "mensual", "2meses", "6meses", "anual"]),
    destNom: t(120),
    destTel: t(60),
    destMail: t(320),
    marcas: z.array(day).max(400),
  })
  .strict()
export const gastoSchema = z
  .object({
    categoria: z.enum(["medicacion", "estudios", "traslados", "cuidado", "consulta", "tramites", "otro"]),
    monto: z.number().nonnegative().max(1e10),
    frecuencia: z.enum(["unico", "mensual", "trimestral"]),
    descripcion: t(300),
    telefono: t(60),
    nota: t(500),
    fecha: day,
    // C4 (ADR-040): moneda de quien lo cargó (ISO); sin ella, el gasto es anterior a C4 y en pesos argentinos.
    moneda: z.string().regex(/^[A-Z]{3}$/).optional(),
  })
  .strict()
export const coberturaSchema = z.object({ cobertura: t(200).min(1), afiliado: t(120) }).strict()
// Complementos de registros clínicos existentes: no los modifican ni reemplazan.
export const sintomaNivelSchema = z.object({ newsId: z.string().uuid(), nivel: z.enum(["leve", "moderado", "grave", "bien"]) }).strict()
export const notaRolSchema = z.object({ instructionId: z.string().uuid(), rol: z.enum(["paciente", "cuidador"]), texto: t(2000) }).strict()
export const itemSchemas = { turno: turnoSchema, medico: medicoSchema, tramite: tramiteSchema, gasto: gastoSchema, cobertura: coberturaSchema, sintoma_nivel: sintomaNivelSchema, nota_rol: notaRolSchema } as const
export type ItemKind = keyof typeof itemSchemas
export const itemKindSchema = z.enum(["turno", "medico", "tramite", "gasto", "cobertura", "sintoma_nivel", "nota_rol"])
export type ItemData<K extends ItemKind> = z.infer<(typeof itemSchemas)[K]>

const author = z.object({ id: z.string().uuid(), name: z.string(), at: z.string() }).strict()
export const circleItemSchema = z
  .object({ id: z.string().uuid(), kind: itemKindSchema, data: z.record(z.unknown()), version: z.number().int().positive(), creator: author, updater: author })
  .strict()
export type CircleItem = z.infer<typeof circleItemSchema>
export const circleItemsSchema = z.object({ status: z.literal(200), items: z.array(circleItemSchema) }).strict()
export const itemCommandSchema = z
  .object({
    id: z.string().uuid(),
    kind: itemKindSchema,
    expectedVersion: z.number().int().min(0).max(2147483646),
    delete: z.boolean(),
    data: z.record(z.unknown()).nullable(),
  })
  .strict()
export type ItemCommand = z.infer<typeof itemCommandSchema>
// Devuelve la clave del mensaje: la ruta la lanza como CareError y se traduce en el borde.
export function itemProblem(c: ItemCommand): "careInstructions.errors.reviewPayload" | "careInstructions.errors.reviewFields" | null {
  if (c.delete) return c.expectedVersion > 0 ? null : "careInstructions.errors.reviewPayload"
  const parsed = itemSchemas[c.kind].safeParse(c.data)
  return parsed.success ? null : "careInstructions.errors.reviewFields"
}

// Perfil personal (sc-registro, sc-bienestar «tu salud también importa», médico de cabecera, test).
const choice = (max = 60) => t(max).nullable()
export const personaSchema = z.object({ alias: t(40).min(1), relacion: t(60) }).strict()
export type Persona = z.infer<typeof personaSchema>
/** «Mamá · Alex Prueba» si la cuenta le puso un alias; si no, el nombre de la ficha. */
export function personaLabel(name: string, persona: Persona | undefined) {
  const alias = persona?.alias.trim()
  return alias ? `${alias} · ${name}` : name
}
export const profileNameSchema = z.object({ name: z.string().trim().min(2).max(120) }).strict()
export const personalProfileSchema = z
  .object({
    nacimiento: day.nullable().optional(),
    genero: choice().optional(),
    pais: choice().optional(),
    // CU-10: ciudad de residencia, para que Red y Para vos muestren lo que está cerca.
    ciudad: t(80).optional(),
    profesion: t(120).optional(),
    gustos: z.array(t(60)).max(30).optional(),
    otroGusto: t(200).optional(),
    cuidadoDividido: z.enum(["si", "no"]).nullable().optional(),
    salud: z
      .object({
        sueno: choice(),
        enfermedades: z.array(t(60)).max(20),
        // CU-11: lo que escribe o dicta cuando su enfermedad no está en la lista («otra»).
        enfermedadOtra: t(200),
        consulta: choice(),
        presion: choice(),
        hobbies: z.array(t(60)).max(20),
        hobbyFrecuencia: choice(),
        actividades: z.enum(["si", "no"]).nullable(),
        lectura: z.enum(["si", "no"]).nullable(),
      })
      .partial()
      .strict()
      .optional(),
    // C4 (ADR-040): moneda de los gastos elegida a mano; nula = la del país.
    moneda: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
    // C2 (ADR-038): consentimiento explícito para guardar enfermedades crónicas (dato de salud). Sin él no se guardan.
    saludConsentimiento: z.object({ fecha: day }).strict().nullable().optional(),
    medicoCabecera: z.object({ nombre: t(200), especialidad: t(120), telefono: t(60), mail: t(320) }).strict().nullable().optional(),
    ingresos: z.enum(["si", "parcial", "no"]).nullable().optional(),
    test: z.record(z.enum(["si", "a veces", "no"])).optional(),
    moods: z.record(z.string().uuid(), z.enum(["😮‍💨", "😔", "😐", "🙂", "😊"])).optional(),
    compartirGastos: z.object({ nombre: t(120), telefono: t(60), frecuencia: z.enum(["mensual", "semanal", "unico"]) }).strict().nullable().optional(),
    // CU-10: varias personas con quienes compartir el resumen de gastos (reemplaza al contacto único).
    compartirGastosCon: z.array(z.object({ id: z.string().uuid(), nombre: t(120).min(1), telefono: t(60), frecuencia: z.enum(["mensual", "semanal", "unico"]) }).strict()).max(20).optional(),
    gastosPropios: z.array(gastoSchema.extend({ id: z.string().uuid() }).strict()).max(500).optional(),
    turnosPropios: z.array(z.object({ id: z.string().uuid(), medico: t(200).min(1), especialidad: t(120), fecha: day.nullable(), hora: time.nullable() }).strict()).max(200).optional(),
    // CU-10: cómo llama la cuenta a cada persona que cuida (por círculo). Privado: no cambia la ficha
    // del hospital ni lo ven otros integrantes, resúmenes o PDFs.
    personas: z.record(z.string().uuid(), personaSchema).optional(),
    // CU-10: escala de sobrecarga sin terminar (se retoma desde acá) y cada cuántos meses recordarla.
    zaritBorrador: z
      .object({ id: z.string().uuid(), respuestas: z.array(z.number().int().min(0).max(4).nullable()).length(22), paso: z.number().int().min(0).max(22), iniciadoEl: z.string().datetime(), consentimiento: z.literal(true) })
      .strict()
      .nullable()
      .optional(),
    zaritRecordatorioMeses: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
  })
  .strict()
export type PersonalProfile = z.infer<typeof personalProfileSchema>
export const personalProfileReadSchema = z
  .object({ status: z.literal(200), data: personalProfileSchema, version: z.number().int().min(0), updatedAt: z.string().nullable() })
  .strict()
export const personalProfileCommandSchema = z.object({ expectedVersion: z.number().int().min(0), data: personalProfileSchema }).strict()
