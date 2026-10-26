// CU-10 (audio de la CEO del 23/10): los médicos de «Turnos y médicos» se relacionan con el «Médico que lo
// indicó» de medicación e indicaciones. Sin cambiar el contrato CU-02: el vínculo es por nombre normalizado.
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const m = load("lib/care/professional-match.ts")
assert.equal(m.normalizarNombre("  Dra.  María José   Pérez "), "maria jose perez")
assert.equal(m.normalizarNombre("DR GÓMEZ"), "gomez")
assert.equal(m.normalizarNombre("Doctora Ana Ruiz"), "ana ruiz")
assert.equal(m.normalizarNombre("Dr.Juan López"), "juan lopez")
assert.equal(m.normalizarNombre("Licia Pérez"), "licia perez", "Un título solo se quita si termina en punto o espacio")
assert.equal(m.normalizarNombre("Draco Malfoy"), "draco malfoy")
assert.equal(m.normalizarNombre("Dra Ana"), "ana")
assert.equal(m.normalizarNombre(""), "")
assert.equal(m.normalizarNombre(null), "")
assert(m.mismoMedico("Dra. Ana Ruiz", "ana ruiz"))
assert(!m.mismoMedico("Ana Ruiz", "Ana Ruíz Gómez"), "Nombres distintos no se fusionan")
assert(!m.mismoMedico("", ""), "Vacío no coincide con vacío")
// Opciones del selector: primero los médicos del círculo, sin repetir variantes del mismo nombre.
assert.deepEqual(m.opcionesMedicos(["Dra. Ana Ruiz", "Dr. Pablo Sosa"], ["ana ruiz", "Lic. Kinesio", ""]), ["Dra. Ana Ruiz", "Dr. Pablo Sosa", "Lic. Kinesio"])
// Indicaciones de un médico: las que lo nombran, por nombre normalizado.
const rec = (id, professional, title, kind = "medication") => ({ id, kind, current: { content: { professional, name: title, title } } })
const records = [rec("1", "Dra. Ana Ruiz", "Enalapril"), rec("2", "ana ruiz", "Caminar", "general"), rec("3", "Dr. Sosa", "Losartán"), rec("4", "", "Sin médico")]
assert.deepEqual(m.indicacionesDe("Dra. Ana Ruiz", records).map((r) => r.id), ["1", "2"])
assert.deepEqual(m.indicacionesDe("Pablo Sosa", records).map((r) => r.id), [], "«Sosa» y «Pablo Sosa» no se adivinan")
assert(m.esNuevoMedico("Dr. Nuevo", ["Dra. Ana Ruiz"]))
assert(!m.esNuevoMedico("ANA RUIZ", ["Dra. Ana Ruiz"]))
assert(!m.esNuevoMedico("  ", ["Dra. Ana Ruiz"]), "Sin nombre no hay médico nuevo")
console.log("check-care-professional-match: ok")
