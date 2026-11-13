import type { Namespace } from "@/messages"

// Qué espacios de nombres recibe el navegador en cada área (ADR-042). Un NextIntlClientProvider anidado
// reemplaza los mensajes del padre, así que cada área repite «common». Si un componente cliente usa un espacio
// que su área no manda, se ve la clave cruda: las suites en español y el barrido en inglés lo detectan.
export const AREA_NAMESPACES = {
  root: ["common"],
  web: ["common", "web"],
  auth: ["common", "auth", "careAccess", "careShell"],
  staff: [
    "common",
    "staffShell",
    "schedule",
    "patients",
    "consultations",
    "voice",
    "metrics",
    "profile",
    "careSummaries",
    "careDeliveries",
    "careInstructions",
    // El visor de resúmenes del médico monta el lector (careAssist) y useCareIO (careShell).
    "careShell",
    "careAssist",
  ],
  care: [
    "common",
    "careShell",
    "careAccess",
    "careOnboarding",
    "careToday",
    "careInstructions",
    "careFollowUp",
    "careSummaries",
    "careDeliveries",
    "careAssist",
    "careReminders",
    "careWellbeing",
    "careExpenses",
    "careAppointments",
    "careNetwork",
  ],
  admin: ["common", "admin", "staffShell", "careNetwork", "patients"],
} satisfies Record<string, Namespace[]>
export type Area = keyof typeof AREA_NAMESPACES
