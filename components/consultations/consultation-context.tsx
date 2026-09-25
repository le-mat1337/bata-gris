import { UserRound } from "lucide-react"

export function ConsultationContext({ name, dni }: { name?: string | null; dni?: string | null }) {
  return (
    <section aria-label="Paciente de esta consulta" className="rounded-xl border bg-card p-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <UserRound className="h-4 w-4" aria-hidden="true" />
        Paciente de esta consulta
      </p>
      <p className="mt-1 break-words text-lg font-semibold">{name || "Paciente sin identificar"}</p>
      <p className="break-words text-sm text-muted-foreground">
        Documento: {dni || "No informado"}
      </p>
    </section>
  )
}

const steps = ["Paciente", "Registrar consulta", "Revisar", "Finalizar"]
export function ConsultationProgress({
  current,
  complete = false,
}: {
  current: number
  complete?: boolean
}) {
  return (
    <ol aria-label="Etapas de la consulta" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {steps.map((label, index) => (
        <li
          key={label}
          aria-current={!complete && current === index ? "step" : undefined}
          className={`rounded-lg border px-3 py-2 text-sm ${current === index ? "border-primary bg-accent font-semibold text-primary" : "bg-card text-muted-foreground"}`}
        >
          <span className="mr-2">{index + 1}.</span>
          {label}
        </li>
      ))}
    </ol>
  )
}
