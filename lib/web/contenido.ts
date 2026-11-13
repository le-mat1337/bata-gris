import type { AppLocale } from "@/lib/i18n/config"
import { CONTENIDO_ES } from "./contenido.es"
import { CONTENIDO_EN } from "./contenido.en"

// Contenido de la landing de labatagris.com (fase B, ADR-036; idiomas, ADR-042). Los textos viven en un módulo por
// idioma (contenido.es.ts, fuente; contenido.en.ts) con esta misma forma. Reglas del brief en los dos idiomas,
// controladas por scripts/check-web-content.mjs: «plataforma»/«platform», nunca «app»; sin precios, planes ni
// pruebas gratis; sin nombres de clientes ni de quienes dejaron las citas; único mail visible info@labatagris.com.

export type Cita = { texto: string; quien: string }
export type Cifra = { valor: string; texto: string }
type Enlace = { href: string; texto: string }
type Fila = { texto: string; pill: string }
type Lista = readonly string[]

export type Contenido = {
  MARCA: string
  NAV: { enlaces: readonly Enlace[]; ingresar: string; demo: string }
  HERO: { titulo: string; subtitulo: string; frase: string; boton: string; logoAlt: string }
  PUERTAS: readonly { href: string; icono: string; titulo: string; texto: string }[]
  VOCES: {
    etiqueta: string
    titulo: string
    bajada: string
    citas: readonly Cita[]
    cifras: readonly Cifra[]
    extra: string
    fuente: string
  }
  HISTORIA: { etiqueta: string; titulo: string; texto: string }
  DISTINTOS: { etiqueta: string; titulo: string; puntas: readonly [string, string]; texto: string }
  PUBLICOS: {
    profesionales: {
      id: "profesionales"
      etiqueta: string
      titulo: string
      frase: string
      items: Lista
      tarjeta: { titulo: string; estado: string; filas: readonly Fila[]; nota: string }
    }
    familias: { id: "familias"; etiqueta: string; titulo: string; frase: string; items: Lista; mascotaAlt: string }
    empresas: {
      id: "empresas"
      etiqueta: string
      titulo: string
      bajada: string
      items: Lista
      tarjeta: { titulo: string; filas: readonly Fila[] }
    }
    boton: string
  }
  CONFIANZA: { etiqueta: string; titulo: string; tarjetas: readonly { icono: string; titulo: string; texto: string }[] }
  FORMULARIO: {
    etiqueta: string
    titulo: string
    soy: string
    mensaje: string
    robot: string
    enviar: string
    enviando: string
    privacidad: string
    privacidadEnlace: string
    sinSalud: string
    gracias: { titulo: string; texto: string }
    tope: string
    error: string
    revisar: string
  }
  PIE: { lema: string; contacto: string; redes: Lista; pronto: string; privacidad: string }
}

/** El español, para las pruebas del brief (scripts/check-web-content.mjs) que fijan sus textos exactos. */
export const CONTENIDO: Contenido = CONTENIDO_ES

/** Contenido de la landing en el idioma del pedido. Solo en el servidor: a los componentes cliente les llega por props. */
export const contenidoDe = (locale: AppLocale): Contenido => (locale === "en-US" ? CONTENIDO_EN : CONTENIDO_ES)
