import { initializeApp } from "firebase/app"
import { getFirestore } from "firebase/firestore"
import { getAuth } from "firebase/auth"

// Configuración específica para tu proyecto "inter"
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "inter.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "inter",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "inter.appspot.com",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  // Configuración específica para región nam5
  databaseURL: `https://inter-default-rtdb.nam5.firebasedatabase.app/`,
}

// Validar configuración
const requiredFields = ["apiKey", "messagingSenderId", "appId"]
const missingFields = requiredFields.filter((field) => !firebaseConfig[field as keyof typeof firebaseConfig])

if (missingFields.length > 0) {
  console.error("❌ Faltan las siguientes configuraciones de Firebase:", missingFields)
  console.log("🔧 Ve a la pestaña 'Configuración' para obtener ayuda")
}

// Inicializar Firebase
let app
let db
let auth

try {
  app = initializeApp(firebaseConfig)
  db = getFirestore(app)
  auth = getAuth(app)

  console.log("✅ Firebase inicializado correctamente")
  console.log("📊 Proyecto:", firebaseConfig.projectId)
  console.log("🌍 Región: nam5")
} catch (error) {
  console.error("❌ Error inicializando Firebase:", error)
}

export { db, auth }
export default app
