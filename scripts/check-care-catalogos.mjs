// CU-11 (feedback de la CEO del 26/10): listas para elegir en vez de escribir. Especialidades del médico,
// enfermedades propias de quien cuida (lista del prototipo + «otra») y diagnósticos de la persona cuidada.
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const c = load("lib/care/catalogos.ts")

// Especialidades: sin repetidos, conserva las que ya podían estar guardadas y suma las que faltaban.
assert.equal(new Set(c.ESPECIALIDADES).size, c.ESPECIALIDADES.length, "Especialidades sin repetidos")
for (const e of ["Clínico/a general", "Cardiólogo/a", "Neurólogo/a", "Geriatra", "Psicólogo/a", "Kinesiología", "Nutrición", "Coordinador/a de trasplante"]) assert(c.ESPECIALIDADES.includes(e), `Conserva ${e}`)
for (const e of ["Médico/a de familia", "Pediatra", "Reumatólogo/a", "Hematólogo/a", "Odontólogo/a", "Fonoaudiología", "Cuidados paliativos"]) assert(c.ESPECIALIDADES.includes(e), `Suma ${e}`)
assert.equal(c.ESPECIALIDADES[0], "Clínico/a general", "La más común primero")

// Enfermedades propias: las del prototipo de la CEO, «ninguna» y «otra».
for (const e of ["presión alta", "diabetes", "colesterol", "hipotiroidismo", "ansiedad / depresión", "migraña", "asma", "problemas cardíacos", "artritis / artrosis", "esclerosis múltiple", "epoc / problemas respiratorios"]) assert(c.ENFERMEDADES_PROPIAS.includes(e), `Enfermedad del prototipo: ${e}`)
assert.equal(c.ENFERMEDADES_PROPIAS.at(-1), "otra")
assert(!c.ENFERMEDADES_PROPIAS.includes("ninguna"), "«ninguna» va aparte")

// Elegir: «ninguna» excluye al resto; marcar otra cosa quita «ninguna»; tocar de nuevo desmarca.
assert.deepEqual(c.elegirEnfermedad(["diabetes"], "ninguna"), ["ninguna"])
assert.deepEqual(c.elegirEnfermedad(["ninguna"], "asma"), ["asma"])
assert.deepEqual(c.elegirEnfermedad(["asma", "migraña"], "asma"), ["migraña"])
assert.deepEqual(c.elegirEnfermedad(undefined, "otra"), ["otra"])
assert.deepEqual(c.elegirEnfermedad(["ninguna"], "ninguna"), [], "Tocar «ninguna» marcada la desmarca")

// Diagnósticos de la persona cuidada (prototipo, paso «tu familiar»).
for (const d of ["Alzheimer", "Parkinson", "Demencia", "Diabetes", "Hipertensión", "ACV / secuelas", "Cáncer", "Insuficiencia cardíaca", "Insuficiencia renal", "EPOC / enf. respiratoria", "Artritis / artrosis", "Osteoporosis", "Pérdida de audición", "Pérdida de visión", "Movilidad reducida", "Enfermedad rara"]) assert(c.DIAGNOSTICOS.includes(d), `Diagnóstico del prototipo: ${d}`)
assert.equal(new Set(c.DIAGNOSTICOS).size, c.DIAGNOSTICOS.length)

// Texto para mostrar: «otra» se reemplaza por lo escrito y no se repite.
assert.equal(c.textoEnfermedades(["presión alta", "otra"], "Fibromialgia"), "presión alta, Fibromialgia")
assert.equal(c.textoEnfermedades(["otra"], "  "), "otra")
assert.equal(c.textoEnfermedades([], ""), "")
console.log("check-care-catalogos: listas y elección aprobadas")
