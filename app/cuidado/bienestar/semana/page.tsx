import { CareWellbeing } from "@/components/care/wellbeing"
export const metadata = { title: "¿Cómo fue tu semana?" }
// C2 (ADR-038): check-in semanal con puntaje de bienestar, privado de la cuenta.
export default function SemanaPage() { return <CareWellbeing view="semana" /> }
