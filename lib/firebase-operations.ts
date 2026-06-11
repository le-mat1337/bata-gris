import {
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  Timestamp,
} from "firebase/firestore"

// Importación condicional para evitar errores de configuración
let db: any = null

try {
  const firebaseModule = await import("./firebase")
  db = firebaseModule.db
} catch (error) {
  console.error("❌ Error importando Firebase:", error)
}

// TODO(migración): este módulo se reemplaza por Supabase (ver
// docs/SUPABASE_MIGRATION_PLAN.md). El doctor ("Dr. Leandro Balboni",
// matrícula 680108) está hardcodeado en cada write; debe derivarse de la
// sesión autenticada. No construir features nuevas sobre este archivo.

// Estructura de datos del paciente según especificaciones
export interface PatientData {
  // Información del doctor
  doctorNombre: string
  doctorMatricula: string

  // Datos del paciente
  nombreApellido: string
  pteid: string
  edad: number
  fechaNacimiento: string
  genero: string
  nacionalidad: string
  Domicilio: string
  Telefono: string
  Email: string
  cobertura: string

  // Persona a cargo
  "Persona a cargo": string
  "Telefono de Persona a cargo": string

  // Información médica
  motivoConsulta: string
  sintomas: string
  alergias: string
  enfermedadesPreexistentes: string
  antecedentesFamiliares: string // Renamed from enfermedadesFamiliares
  diagnosticoPresuntivo: string
  planTerapeutico: string
  "Estudios Complementarios": string

  // Campos adicionales con manejo de "no informa"
  medicamentosActuales: string
  habitosToxicos: string
  antecedentesQuirurgicos: string

  // Metadatos
  fechaConsulta: Timestamp
  sesionId?: string
  transcripcionCompleta?: string
  analisisIA?: any
}

// Función para verificar si Firebase está configurado
function checkFirebaseConfig() {
  if (!db) {
    throw new Error("Firebase no está configurado correctamente. Ve a la pestaña 'Configuración' para obtener ayuda.")
  }
}

// Crear nuevo registro de paciente en la colección "pacientes"
export async function createPatientRecord(patientData: Omit<PatientData, "fechaConsulta">) {
  try {
    checkFirebaseConfig()

    const docRef = await addDoc(collection(db, "pacientes"), {
      ...patientData,
      doctorNombre: "Dr. Leandro Balboni",
      doctorMatricula: "680108",
      fechaConsulta: Timestamp.now(),
    })

    console.log("✅ Paciente guardado con ID:", docRef.id)
    return { success: true, id: docRef.id }
  } catch (error: any) {
    console.error("❌ Error creando registro de paciente:", error)

    let errorMessage = "Error desconocido"
    if (error.code === "auth/invalid-api-key") {
      errorMessage = "Clave de API de Firebase inválida. Ve a la pestaña 'Configuración'."
    } else if (error.code === "permission-denied") {
      errorMessage = "Permisos insuficientes. Verifica las reglas de Firestore."
    } else if (error.message?.includes("Firebase")) {
      errorMessage = "Error de configuración de Firebase. Ve a la pestaña 'Configuración'."
    }

    return { success: false, error: errorMessage }
  }
}

// Obtener todos los pacientes (de ambas colecciones si es necesario)
export async function getAllPatients() {
  try {
    checkFirebaseConfig()

    // Primero intentar obtener de la colección "pacientes"
    const patients: any[] = []

    try {
      const q1 = query(collection(db, "pacientes"), orderBy("fechaConsulta", "desc"))
      const querySnapshot1 = await getDocs(q1)
      querySnapshot1.forEach((doc) => {
        patients.push({
          id: doc.id,
          source: "pacientes",
          ...doc.data(),
        })
      })
    } catch (error) {
      console.log("No se encontró la colección 'pacientes'")
    }

    // También obtener de la colección "todos" (datos existentes)
    try {
      const q2 = query(collection(db, "todos"))
      const querySnapshot2 = await getDocs(q2)
      querySnapshot2.forEach((doc) => {
        patients.push({
          id: doc.id,
          source: "todos",
          ...doc.data(),
        })
      })
    } catch (error) {
      console.log("No se encontró la colección 'todos'")
    }

    console.log(`✅ Obtenidos ${patients.length} pacientes`)
    return { success: true, data: patients }
  } catch (error: any) {
    console.error("❌ Error obteniendo pacientes:", error)

    let errorMessage = "Error obteniendo pacientes"
    if (error.code === "auth/invalid-api-key") {
      errorMessage = "Clave de API de Firebase inválida"
    } else if (error.code === "permission-denied") {
      errorMessage = "Sin permisos para leer datos. Verifica las reglas de Firestore."
    }

    return { success: false, error: errorMessage }
  }
}

// Buscar pacientes por nombre o DNI
export async function searchPatients(searchTerm: string) {
  try {
    checkFirebaseConfig()

    const patients: any[] = []

    // Buscar en ambas colecciones
    const collections = ["pacientes", "todos"]

    for (const collectionName of collections) {
      try {
        const q = query(
          collection(db, collectionName),
          where("nombreApellido", ">=", searchTerm),
          where("nombreApellido", "<=", searchTerm + "\uf8ff"),
        )

        const querySnapshot = await getDocs(q)
        querySnapshot.forEach((doc) => {
          patients.push({
            id: doc.id,
            source: collectionName,
            ...doc.data(),
          })
        })
      } catch (error) {
        console.log(`No se pudo buscar en la colección '${collectionName}'`)
      }
    }

    return { success: true, data: patients }
  } catch (error: any) {
    console.error("❌ Error buscando pacientes:", error)
    return { success: false, error: error.message }
  }
}

// Función para migrar datos de "todos" a "pacientes"
export async function migrateTodosToPatients() {
  try {
    checkFirebaseConfig()

    const todosQuery = query(collection(db, "todos"))
    const todosSnapshot = await getDocs(todosQuery)

    let migratedCount = 0

    for (const todoDoc of todosSnapshot.docs) {
      const data = todoDoc.data()

      // Crear documento en la colección "pacientes"
      await addDoc(collection(db, "pacientes"), {
        ...data,
        doctorNombre: "Dr. Leandro Balboni",
        doctorMatricula: "680108",
        fechaConsulta: data.fechaConsulta || Timestamp.now(),
        migratedFrom: "todos",
        originalId: todoDoc.id,
      })

      migratedCount++
    }

    console.log(`✅ Migrados ${migratedCount} registros de 'todos' a 'pacientes'`)
    return { success: true, migratedCount }
  } catch (error: any) {
    console.error("❌ Error migrando datos:", error)
    return { success: false, error: error.message }
  }
}

// Función para probar la conexión a Firebase
export async function testFirebaseConnection() {
  try {
    checkFirebaseConfig()

    // Intentar leer las colecciones existentes
    const collections = ["pacientes", "todos"]
    const results: any = {}

    for (const collectionName of collections) {
      try {
        const testQuery = query(collection(db, collectionName))
        const snapshot = await getDocs(testQuery)
        results[collectionName] = {
          exists: true,
          count: snapshot.size,
        }
      } catch (error) {
        results[collectionName] = {
          exists: false,
          error: error,
        }
      }
    }

    return { success: true, message: "Conexión a Firebase exitosa", collections: results }
  } catch (error: any) {
    console.error("❌ Error probando conexión:", error)
    return { success: false, error: error.message }
  }
}

// Actualizar registro de paciente
export async function updatePatientRecord(patientId: string, updates: Partial<PatientData>) {
  try {
    checkFirebaseConfig()
    const patientRef = doc(db, "pacientes", patientId)
    await updateDoc(patientRef, updates)
    return { success: true }
  } catch (error: any) {
    console.error("❌ Error actualizando paciente:", error)
    return { success: false, error: error.message }
  }
}

// Eliminar registro de paciente
export async function deletePatientRecord(patientId: string) {
  try {
    checkFirebaseConfig()
    await deleteDoc(doc(db, "pacientes", patientId))
    return { success: true }
  } catch (error: any) {
    console.error("❌ Error eliminando paciente:", error)
    return { success: false, error: error.message }
  }
}

// Crear sesión de consulta
export async function createConsultationSession(sessionData: any) {
  try {
    checkFirebaseConfig()
    const docRef = await addDoc(collection(db, "sesiones"), {
      ...sessionData,
      doctorNombre: "Dr. Leandro Balboni",
      doctorMatricula: "680108",
      fechaCreacion: Timestamp.now(),
    })
    return { success: true, id: docRef.id }
  } catch (error: any) {
    console.error("❌ Error creando sesión:", error)
    return { success: false, error: error.message }
  }
}
