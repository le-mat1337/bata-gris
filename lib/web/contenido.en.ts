import type { Contenido } from "./contenido"

// English (en-US) landing copy for labatagris.com (ADR-042), adapted from the CEO's Spanish brief (contenido.es.ts):
// same structure and claims, written as plain US marketing English rather than a literal translation. Same brief
// rules, checked by scripts/check-web-content.mjs: "platform", never "app" for our product; no prices, plans or free
// trials; no client names or names of the people quoted; info@labatagris.com is the only visible email address.
// The slogan "We care for those who care" is pending the CEO's approval (docs/i18n/glosario.md).

export const CONTENIDO_EN = {
  MARCA: "La Bata Gris",
  NAV: {
    enlaces: [
      { href: "#profesionales", texto: "Professionals" },
      { href: "#familias", texto: "Families" },
      { href: "#empresas", texto: "Employers" },
    ],
    ingresar: "Sign in",
    demo: "Request a demo",
  },
  HERO: {
    titulo: "We care for those who care",
    subtitulo: "A platform that cares for those who care, with people at the heart of every consultation.",
    frase: "What happens at home reaches the doctor. What the doctor recommends happens at home.",
    boton: "Request a demo",
    logoAlt: "La Bata Gris logo: a figure with raised arms between two silver curves",
  },
  PUERTAS: [
    { href: "#profesionales", icono: "profesional", titulo: "Are you a healthcare professional?", texto: "We've got you covered" },
    { href: "#familias", icono: "familia", titulo: "Are you caring for a family member?", texto: "We're with you" },
    { href: "#empresas", icono: "empresa", titulo: "Are you an employer?", texto: "We care for your team, too" },
  ],
  VOCES: {
    etiqueta: "What we heard",
    titulo: "We listened before we built",
    bajada: "182 responses from 9 countries: caregivers, doctors, patients, and institutions.",
    citas: [
      { texto: "Being a caregiver is extremely stressful, and hardly anyone values it.", quien: "Family caregiver" },
      { texto: "What I most wish I'd had was psychological support.", quien: "Family caregiver" },
      { texto: "The ER is a whole different world from the doctor's office.", quien: "Doctor" },
    ],
    cifras: [
      { valor: "9 in 10", texto: "caregivers are women." },
      { valor: "7 in 10", texto: "family caregivers live with high or very high stress." },
      { valor: "87%", texto: "of caregivers don't use any digital tool to stay organized." },
      { valor: "92%", texto: "of doctors say paperwork takes time away from their patients." },
    ],
    extra: "Your story matters, too. Tell us yours.",
    fuente: "Surveys conducted by La Bata Gris, June to August 2026. Samples: 25 caregivers, 13 doctors, and 42 healthcare professionals.",
  },
  HISTORIA: {
    etiqueta: "Our story",
    titulo: "I've been on both sides",
    texto:
      "I'm Caro, founder of La Bata Gris. I'm a healthcare professional, and I was caring for my parents at the same time. I've been on both sides of the system, and I know what it's like to be exhausted and keep caring anyway. La Bata Gris was born from that experience.",
  },
  DISTINTOS: {
    etiqueta: "Why we're different",
    titulo: "We connect both ends of care",
    puntas: ["Clinic", "Home"],
    texto:
      "There are apps for families and AI for doctors. But care breaks down between the clinic and home. La Bata Gris connects both ends and cares for those who care on both sides: the family and the healthcare professional.",
  },
  PUBLICOS: {
    profesionales: {
      id: "profesionales",
      etiqueta: "For healthcare professionals",
      titulo: "We've got you covered",
      frase: "Less paperwork, more time to listen.",
      items: [
        "Voice capture of the consultation",
        "A structured note for the medical record",
        "A summary of what happened at home with your patient",
        "Invitations for your patients' families",
      ],
      tarjeta: {
        titulo: "Consultation · 10:30 AM",
        estado: "Recording",
        filas: [
          { texto: "Structured note", pill: "Ready for review" },
          { texto: "What happened at home", pill: "3 updates" },
        ],
        nota: "AI assists. The clinician decides.",
      },
    },
    familias: {
      id: "familias",
      etiqueta: "For caregiving families",
      titulo: "We're with you",
      frase: "Leave the notebook and the group chat behind.",
      items: ["Medications and appointments, with reminders", "A care network with your family", "Shared expenses and paperwork"],
      mascotaAlt: "The La Bata Gris mascot, a little doctor in a lab coat, waving",
    },
    empresas: {
      id: "empresas",
      etiqueta: "For employers",
      titulo: "We care for your team, too",
      bajada:
        "Some of your employees are caring for a family member, and almost no company knows how many. That caregiving turns into absenteeism, stress, and turnover.",
      items: [
        "The platform for your employees",
        "Live training sessions with specialist doctors",
        "HR reports with no health data",
      ],
      tarjeta: {
        titulo: "The “Caring for those who care” program",
        filas: [
          { texto: "Live training", pill: "Specialists" },
          { texto: "HR report", pill: "No health data" },
        ],
      },
    },
    boton: "Request a demo",
  },
  CONFIANZA: {
    etiqueta: "Trust",
    titulo: "Designed to care for your data, too",
    tarjetas: [
      { icono: "cifrado", titulo: "Encrypted data", texto: "In transit and at rest." },
      { icono: "ia", titulo: "AI assists", texto: "It doesn't diagnose or prescribe. The clinician decides." },
      { icono: "sesgos", titulo: "Bias-free", texto: "An algorithmic bias program with the Inter-American Development Bank (IDB)." },
      { icono: "decision", titulo: "You decide", texto: "Participation is voluntary: each person chooses what to share." },
    ],
  },
  FORMULARIO: {
    etiqueta: "Request a demo",
    titulo: "Get to know La Bata Gris",
    soy: "I'm a…",
    mensaje: "Anything else you'd like to tell us? (optional)",
    robot: "I'm not a robot",
    enviar: "Send message",
    enviando: "Sending…",
    privacidad:
      "We use your information only to reply to you, and we keep it for up to 12 months. You can ask us to delete it at any time. Ley 25.326 (Argentina's Personal Data Protection Law).",
    privacidadEnlace: "Privacy policy",
    sinSalud: "Don't include health information about the person you care for.",
    gracias: { titulo: "Thank you!", texto: "We received your message. We'll get back to you within one business day." },
    tope: "We're getting a lot of messages right now. Please try again in a little while.",
    error: "We couldn't send your message. Please try again in a few minutes.",
    revisar: "Please check the highlighted fields.",
  },
  PIE: {
    lema: "We care for those who care",
    contacto: "To learn more or schedule a meeting, write to us at",
    redes: ["Instagram", "LinkedIn", "TikTok"],
    pronto: "Coming soon to Google Play and the App Store",
    privacidad: "Privacy policy",
  },
} as const satisfies Contenido
