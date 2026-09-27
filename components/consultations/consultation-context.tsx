import { UserRound } from "lucide-react"

export function ConsultationContext({ name, dni }: { name?: string | null; dni?: string | null }) {
  return (
    <section aria-label="Paciente de esta consulta" className="rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <UserRound className="h-4 w-4" aria-hidden="true" />
        Paciente de esta consulta
      </p>
      <p className="mt-1 break-words text-lg font-semibold">{name || "Paciente sin identificar"}</p>
      <p className="break-words text-sm text-muted-foreground">Documento: {dni || "No informado"}</p>
    </section>
  )
}

const steps = ["Registrar", "Revisar resumen", "Evaluar y finalizar"]
export function ConsultationProgress({ current, complete = false }: { current: number; complete?: boolean }) {
  return (
    <ol aria-label="Etapas de la consulta" className="grid grid-cols-3 gap-2">
      {steps.map((label, index) => (
        <li
          key={label}
          aria-current={!complete && current === index ? "step" : undefined}
          className={`flex items-center gap-2 rounded-lg px-2 py-3 text-xs sm:text-sm ${current === index || complete ? "font-semibold text-primary" : "text-muted-foreground"}`}
        >
          <span
            className={`flex size-8 shrink-0 items-center justify-center rounded-full border ${index <= current || complete ? "border-primary bg-primary text-white" : "bg-white"}`}
          >
            {complete || index < current ? "✓" : index + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  )
}
