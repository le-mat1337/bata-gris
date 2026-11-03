// Formulario «Soy…» de la landing (fase B, ADR-036): campos del brief por perfil, obligatorios mínimos y lectura del
// FormData. Lo usan el formulario (cliente) y la server action; sin dependencias de servidor.

export type Perfil = "profesional" | "familiar" | "empresa"
export type Campo = {
  name: string
  label: string
  tipo?: "text" | "email" | "tel" | "number"
  autocomplete?: string
  obligatorio?: boolean
  ayuda?: string
}

export const PERFILES: Record<Perfil, { etiqueta: string; asunto: "Profesional" | "Familiar" | "Empresa"; campos: Campo[] }> = {
  profesional: {
    etiqueta: "Profesional de la salud",
    asunto: "Profesional",
    campos: [
      { name: "nombre", label: "Nombre", autocomplete: "name", obligatorio: true },
      { name: "especialidad", label: "Especialidad" },
      { name: "institucion", label: "Institución", autocomplete: "organization" },
      { name: "pais", label: "País", autocomplete: "country-name" },
      { name: "mail", label: "Mail", tipo: "email", autocomplete: "email", obligatorio: true },
      { name: "whatsapp", label: "WhatsApp", tipo: "tel", autocomplete: "tel" },
    ],
  },
  familiar: {
    etiqueta: "Familiar que cuida",
    asunto: "Familiar",
    campos: [
      { name: "nombre", label: "Nombre", autocomplete: "name", obligatorio: true },
      { name: "aQuien", label: "¿A quién cuidás?", ayuda: "No incluyas datos de salud de la persona que cuidás." },
      { name: "pais", label: "País", autocomplete: "country-name" },
      { name: "contacto", label: "Mail o WhatsApp", autocomplete: "email", obligatorio: true },
      { name: "horario", label: "Mejor horario para contactarte" },
    ],
  },
  empresa: {
    etiqueta: "Empresa o institución",
    asunto: "Empresa",
    campos: [
      { name: "empresa", label: "Empresa", autocomplete: "organization", obligatorio: true },
      { name: "pais", label: "País", autocomplete: "country-name" },
      { name: "colaboradores", label: "Cantidad de colaboradores", tipo: "number" },
      { name: "nombre", label: "Nombre", autocomplete: "name", obligatorio: true },
      { name: "cargo", label: "Cargo", autocomplete: "organization-title" },
      { name: "mail", label: "Mail", tipo: "email", autocomplete: "email", obligatorio: true },
      { name: "whatsapp", label: "WhatsApp", tipo: "tel", autocomplete: "tel" },
    ],
  },
}

export type Consulta = {
  perfil: Perfil
  nombre: string
  contacto: string
  replyTo: string | null
  datos: Record<string, string>
  mensaje: string | null
}
export type Lectura = { ok: true; consulta: Consulta } | { ok: false; errores: Record<string, string> }

const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const esMail = (v: string) => v.length <= 200 && MAIL.test(v)
const esTelefono = (v: string) => /^[+\d\s().-]+$/.test(v) && v.replace(/\D/g, "").length >= 6
const texto = (form: FormData, name: string) => String(form.get(name) ?? "").trim()

/** Valida lo que mandó el formulario. Los errores van por campo, con el nombre del campo como clave. */
export function leerConsulta(form: FormData): Lectura {
  const perfil = texto(form, "perfil") as Perfil
  const errores: Record<string, string> = {}
  if (!(perfil in PERFILES)) return { ok: false, errores: { perfil: "Elegí si sos profesional, familiar o empresa." } }
  const valores: Record<string, string> = {}
  for (const c of PERFILES[perfil].campos) {
    const v = texto(form, c.name)
    if (c.obligatorio && !v) errores[c.name] = `Completá «${c.label}».`
    else if (v.length > (c.name === "nombre" || c.name === "empresa" ? 120 : 200)) errores[c.name] = "Es demasiado largo."
    else if (v && c.tipo === "email" && !esMail(v)) errores[c.name] = "Revisá el mail."
    else if (v && c.name === "contacto" && !esMail(v) && !esTelefono(v)) errores[c.name] = "Escribí un mail o un número de WhatsApp."
    else if (v && c.tipo === "tel" && !esTelefono(v)) errores[c.name] = "Revisá el número."
    valores[c.name] = v
  }
  const mensaje = texto(form, "mensaje")
  if (mensaje.length > 1000) errores.mensaje = "Puede tener hasta 1000 caracteres."
  if (form.get("robot") !== "on") errores.robot = "Marcá la casilla para enviar."
  if (Object.keys(errores).length) return { ok: false, errores }

  const contacto = perfil === "familiar" ? valores.contacto : valores.mail
  const datos: Record<string, string> = {}
  for (const c of PERFILES[perfil].campos) if (c.name !== "nombre" && valores[c.name]) datos[c.label] = valores[c.name]
  return {
    ok: true,
    consulta: { perfil, nombre: valores.nombre, contacto, replyTo: esMail(contacto) ? contacto : null, datos, mensaje: mensaje || null },
  }
}

/** Campo trampa lleno o enviado antes de 3 s desde que se mostró. Sin JavaScript no hay marca: no cuenta como bot. */
export function esBot(form: FormData, ahora: number): boolean {
  if (texto(form, "sitio")) return true
  const t = Number(texto(form, "t"))
  return Number.isFinite(t) && t > 0 && ahora - t < 3000
}
