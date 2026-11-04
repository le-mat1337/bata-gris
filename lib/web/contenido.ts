// Textos de la landing de labatagris.com (fase B, ADR-036), tal como los fija el brief web de la CEO
// (docs/web/origen/2026-11-brief-web.pdf). Para sumar citas o cifras, agregalas a VOCES: la página las acomoda sola.
// Reglas del brief, controladas por scripts/check-web-content.mjs: «plataforma», nunca «app»; sin precios, planes ni
// pruebas gratis; sin nombres de clientes ni de quienes dejaron las citas; único mail visible info@labatagris.com.

export type Cita = { texto: string; quien: string }
export type Cifra = { valor: string; texto: string }

export const CONTENIDO = {
  MARCA: "La Bata Gris",
  NAV: {
    enlaces: [
      { href: "#profesionales", texto: "Profesionales" },
      { href: "#familias", texto: "Familias" },
      { href: "#empresas", texto: "Empresas" },
    ],
    ingresar: "Ingresar",
    demo: "Solicitá tu demo",
  },
  HERO: {
    titulo: "Cuidamos a quienes cuidan",
    subtitulo: "Una plataforma que cuida a quienes cuidan, poniendo a las personas en el centro de la consulta.",
    frase: "Lo que pasa en casa llega a la consulta. Lo que se indica en la consulta se cumple en casa.",
    boton: "Solicitá tu demo",
    logoAlt: "Logo de La Bata Gris: una figura con los brazos en alto entre dos curvas plateadas",
  },
  PUERTAS: [
    { href: "#profesionales", icono: "profesional", titulo: "¿Sos profesional de la salud?", texto: "Tenemos tu plan" },
    { href: "#familias", icono: "familia", titulo: "¿Sos familiar y cuidás a alguien?", texto: "Te acompañamos" },
    { href: "#empresas", icono: "empresa", titulo: "¿Sos empresa?", texto: "También cuidamos a tu equipo" },
  ],
  VOCES: {
    etiqueta: "Lo que nos dijeron",
    titulo: "Escuchamos antes de construir",
    bajada: "182 respuestas de 9 países: cuidadores, médicos, pacientes e instituciones.",
    citas: [
      { texto: "La tarea del cuidador es sumamente estresante y con poca valoración.", quien: "Cuidadora familiar" },
      { texto: "Lo que más me hubiera gustado tener es apoyo psicológico.", quien: "Cuidadora familiar" },
      { texto: "No es lo mismo la guardia que el consultorio.", quien: "Médico" },
    ] satisfies Cita[],
    cifras: [
      { valor: "9 de cada 10", texto: "personas que cuidan son mujeres." },
      { valor: "7 de cada 10", texto: "familiares que cuidan viven con estrés alto o muy alto." },
      { valor: "87%", texto: "de quienes cuidan no usa ninguna herramienta digital para organizarse." },
      { valor: "92%", texto: "de los médicos dice que los papeles le quitan tiempo con sus pacientes." },
    ] satisfies Cifra[],
    extra: "Tu historia también cuenta. Contanos la tuya.",
    fuente: "Encuestas propias de La Bata Gris, junio a agosto de 2026. Muestras: 25 cuidadores, 13 médicos, 42 profesionales de salud.",
  },
  HISTORIA: {
    etiqueta: "Nuestra historia",
    titulo: "Estuve de los dos lados",
    texto:
      "Carolina Ferretti, fundadora de La Bata Gris, es profesional de la salud y fue cuidadora de sus papás al mismo tiempo. Estuvo de los dos lados del sistema y sabe lo que es estar agotada y seguir cuidando. De esa experiencia nace La Bata Gris.",
    foto: "Foto de Carolina",
  },
  DISTINTOS: {
    etiqueta: "Por qué somos distintos",
    titulo: "Unimos las dos puntas del cuidado",
    puntas: ["Consulta", "Casa"],
    texto:
      "Hay apps para las familias y hay IA para los médicos. Pero el cuidado se corta entre la consulta y la casa. La Bata Gris une las dos puntas y cuida a quienes cuidan de los dos lados: la familia y el profesional de la salud.",
  },
  PUBLICOS: {
    profesionales: {
      id: "profesionales",
      etiqueta: "Para profesionales de la salud",
      titulo: "Tenemos tu plan",
      frase: "Menos papeles, más tiempo para escuchar.",
      items: [
        "Captura de la consulta por voz",
        "Nota estructurada para la historia clínica",
        "Resumen de lo que pasó en casa con tu paciente",
        "Invitación a las familias de tus pacientes",
      ],
      tarjeta: {
        titulo: "Consulta · 10:30",
        estado: "Grabando",
        filas: [
          { texto: "Nota estructurada", pill: "Lista para revisar" },
          { texto: "Lo que pasó en casa", pill: "3 novedades" },
        ],
        nota: "La IA asiste. El profesional decide.",
      },
    },
    familias: {
      id: "familias",
      etiqueta: "Para familias que cuidan",
      titulo: "Te acompañamos",
      frase: "Dejá el cuaderno y el grupo de WhatsApp.",
      items: ["Medicación y turnos con recordatorios", "Red de cuidado con tu familia", "Gastos y trámites compartidos"],
      mascotaAlt: "La mascota de La Bata Gris, una pequeña médica con guardapolvo, saludando",
    },
    empresas: {
      id: "empresas",
      etiqueta: "Para empresas",
      titulo: "También cuidamos a tu equipo",
      bajada:
        "Una parte de tu equipo cuida a un familiar y casi ninguna empresa sabe cuántos son. Ese cuidado se convierte en ausentismo, estrés y rotación.",
      items: [
        "La plataforma para tus colaboradores",
        "Capacitaciones en vivo con médicos especialistas",
        "Reporte para Recursos Humanos, sin datos de salud",
      ],
      tarjeta: {
        titulo: "Programa Cuidar a quienes cuidan",
        filas: [
          { texto: "Capacitación en vivo", pill: "Especialistas" },
          { texto: "Reporte para RRHH", pill: "Sin datos de salud" },
        ],
      },
    },
    boton: "Solicitá tu demo",
  },
  CONFIANZA: {
    etiqueta: "Confianza",
    titulo: "Diseñada para cuidar también tus datos",
    tarjetas: [
      { icono: "cifrado", titulo: "Datos cifrados", texto: "En tránsito y en reposo." },
      { icono: "ia", titulo: "La IA asiste", texto: "No diagnostica ni receta. El profesional decide." },
      { icono: "sesgos", titulo: "Sin sesgos", texto: "Programa de sesgos algorítmicos con el BID." },
      { icono: "decision", titulo: "Vos decidís", texto: "Participación voluntaria: cada persona elige qué comparte." },
    ],
  },
  FORMULARIO: {
    etiqueta: "Solicitá tu demo",
    titulo: "Conocé La Bata Gris",
    soy: "Soy…",
    mensaje: "¿Querés contarnos algo más? (opcional)",
    robot: "No soy un robot",
    enviar: "Enviar consulta",
    enviando: "Enviando…",
    privacidad:
      "Usamos tus datos solo para responder tu consulta y los guardamos hasta 12 meses. Podés pedir que los borremos cuando quieras. Ley 25.326 de Protección de Datos Personales.",
    privacidadEnlace: "Política de privacidad",
    sinSalud: "No incluyas datos de salud de la persona que cuidás.",
    gracias: { titulo: "¡Gracias!", texto: "Recibimos tu consulta. Te contactamos en menos de 24 horas hábiles." },
    tope: "Recibimos muchas consultas en poco tiempo. Probá de nuevo en un rato.",
    error: "No pudimos enviar tu consulta. Probá de nuevo en un ratito.",
    revisar: "Revisá los campos marcados.",
  },
  PIE: {
    lema: "Cuidamos a quienes cuidan",
    contacto: "Si querés saber más o agendar una reunión, escribinos a",
    redes: ["Instagram", "LinkedIn", "TikTok"],
    pronto: "Próximamente en Google Play y App Store",
    privacidad: "Política de privacidad",
  },
} as const
