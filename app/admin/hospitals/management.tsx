"use client"
import { useActionState, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { createPasswordResetAction } from "../actions"
import { resetFormInitialState } from "../form-state"
type Hospital = { id: string; name: string; zone: string; active: boolean }
type Person = {
  user_id: string
  hospital_id: string
  name: string
  email: string
  role: string
  deactivated_at: string | null
}
function Reset({ id }: { id: string }) {
  const [state, action, busy] = useActionState(createPasswordResetAction, resetFormInitialState)
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="doctorId" value={id} />
      <Button variant="outline" disabled={busy}>
        Generar recuperación de acceso
      </Button>
      {state.message && <p role="status">{state.message}</p>}
      {state.resetLink && (
        <Input
          readOnly
          value={state.resetLink}
          aria-label="Enlace de recuperación"
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </form>
  )
}
export function HospitalManagement({
  hospitals,
  people,
}: {
  hospitals: Hospital[]
  people: Person[]
}) {
  const router = useRouter()
  const [editing, setEditing] = useState<Hospital | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState("")
  async function send(data: unknown) {
    if (busy) return
    setBusy(true)
    setMessage("")
    try {
      const r = await fetch("/api/admin/hospitals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
      const d = await r.json()
      if (!r.ok) throw Error(d.error)
      setMessage("Cambio guardado")
      setEditing(null)
      router.refresh()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "No se pudo guardar")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-6">
      <form
        key={editing?.id ?? "new"}
        className="space-y-3 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void send({
            kind: "hospital",
            ...(editing ? { id: editing.id } : {}),
            name: f.get("name"),
            zone: f.get("zone"),
            active: f.get("active") === "on",
          })
        }}
      >
        <h2 className="text-xl font-semibold">{editing ? "Editar hospital" : "Crear hospital"}</h2>
        <label className="block">
          Nombre
          <Input name="name" defaultValue={editing?.name} minLength={2} maxLength={160} required />
        </label>
        <label className="block">
          Zona horaria
          <Input name="zone" defaultValue={editing?.zone ?? "America/Argentina/Tucuman"} required />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={editing?.active ?? true} />
          Activo
        </label>
        <div className="flex gap-2">
          <Button disabled={busy}>Guardar hospital</Button>
          {editing && (
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancelar edición
            </Button>
          )}
        </div>
      </form>
      {message && <p role="status">{message}</p>}
      <label className="block">
        Buscar hospital o persona
        <Input value={filter} onChange={(e) => setFilter(e.target.value)} />
      </label>
      <div className="space-y-3">
        {hospitals
          .filter((h) => h.name.toLowerCase().includes(filter.toLowerCase()))
          .map((h) => (
            <article
              key={h.id}
              className="flex flex-wrap justify-between gap-3 rounded-xl border p-4"
            >
              <div>
                <h2 className="font-semibold">{h.name}</h2>
                <p>
                  {h.active ? "Activo" : "Inactivo"} · {h.zone}
                </p>
              </div>
              <Button variant="outline" onClick={() => setEditing(h)}>
                Editar hospital
              </Button>
            </article>
          ))}
      </div>
      <h2 className="text-xl font-semibold">Personal</h2>
      <div className="space-y-4">
        {people
          .filter((p) => (p.name + " " + p.email).toLowerCase().includes(filter.toLowerCase()))
          .map((p) => (
            <article key={p.user_id} className="space-y-3 rounded-xl border p-4">
              <h3 className="font-semibold">
                {p.name} · {p.role === "doctor" ? "Médico" : "Secretaría"}
              </h3>
              <p>
                {p.email} · {hospitals.find((h) => h.id === p.hospital_id)?.name}
              </p>
              <p>{p.deactivated_at ? "Cuenta desactivada" : "Cuenta activa"}</p>
              <Button
                disabled={busy}
                variant="outline"
                onClick={() =>
                  void send({ kind: "account", id: p.user_id, active: !!p.deactivated_at })
                }
              >
                {p.deactivated_at ? "Reactivar" : "Desactivar"}
              </Button>
              {!p.deactivated_at && <Reset id={p.user_id} />}
            </article>
          ))}
      </div>
    </div>
  )
}
