// Perfil personal privado de la cuenta (lib/care/quick-items.ts): claves nuevas de CU-10.
// Todas opcionales: un perfil guardado antes de CU-10 tiene que seguir siendo válido.
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const q = load("lib/care/quick-items.ts")
const id = "96000000-0000-4000-8000-000000000001"
const ok = (data, label) => assert(q.personalProfileSchema.safeParse(data).success, label)
const bad = (data, label) => assert(!q.personalProfileSchema.safeParse(data).success, label)
ok({}, "Perfil vacío")
ok({ genero: "Femenino", test: { ilusion: "si" }, compartirGastos: { nombre: "Paula", telefono: "11", frecuencia: "mensual" } }, "Perfil anterior a CU-10")

// Alias y relación por persona cuidada: solo en el perfil propio, nunca en la ficha.
ok({ personas: { [id]: { alias: "Mamá", relacion: "Hija" } } }, "Alias y relación")
ok({ personas: { [id]: { alias: "Mamá", relacion: "" } } }, "Relación vacía")
bad({ personas: { "no-uuid": { alias: "Mamá", relacion: "" } } }, "La clave es el círculo")
bad({ personas: { [id]: { alias: "", relacion: "" } } }, "Alias vacío: se borra la entrada, no se guarda vacío")
bad({ personas: { [id]: { alias: "x".repeat(41), relacion: "" } } }, "Alias de hasta 40")
bad({ personas: { [id]: { alias: "Mamá", relacion: "x".repeat(61) } } }, "Relación de hasta 60")
bad({ personas: { [id]: { alias: "Mamá", relacion: "", nombre: "Otro" } } }, "Sin campos extra")
assert.equal(q.personaLabel("Alex Prueba", { alias: "Mamá", relacion: "" }), "Mamá · Alex Prueba")
assert.equal(q.personaLabel("Alex Prueba", undefined), "Alex Prueba")
assert.equal(q.personaLabel("Alex Prueba", { alias: "  ", relacion: "" }), "Alex Prueba")

// Nombre propio visible.
assert.equal(q.profileNameSchema.parse({ name: "  Camila Prueba " }).name, "Camila Prueba")
assert(!q.profileNameSchema.safeParse({ name: "C" }).success)
assert(!q.profileNameSchema.safeParse({ name: "x".repeat(121) }).success)
assert(!q.profileNameSchema.safeParse({ name: "Camila", userId: id }).success, "Nadie elige la cuenta")
console.log("check-care-profile: ok")

// Gastos compartidos con varias personas (CU-10).
const gid = "96000000-0000-4000-8000-000000000003"
ok({ compartirGastosCon: [{ id: gid, nombre: "Tía Marta", telefono: "11 4567-8900", frecuencia: "mensual" }] }, "Varios contactos")
ok({ compartirGastosCon: [{ id: gid, nombre: "Tía Marta", telefono: "", frecuencia: "unico" }] }, "Teléfono opcional")
bad({ compartirGastosCon: [{ id: gid, nombre: "", telefono: "", frecuencia: "mensual" }] }, "Nombre obligatorio")
bad({ compartirGastosCon: [{ id: gid, nombre: "Marta", telefono: "", frecuencia: "diario" }] }, "Frecuencias conocidas")
bad({ compartirGastosCon: Array.from({ length: 21 }, (_, i) => ({ id: `96000000-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, nombre: "X", telefono: "", frecuencia: "mensual" })) }, "Hasta 20 contactos")
console.log("check-care-profile (gastos): ok")

// Ciudad de residencia para Red y Para vos (CU-10).
ok({ pais: "Argentina", ciudad: "Buenos Aires" }, "Ciudad")
bad({ ciudad: "x".repeat(81) }, "Ciudad de hasta 80")
console.log("check-care-profile (ciudad): ok")
