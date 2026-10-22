"use client"
import { useRef, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { quickIdentitySchema, type QuickIdentity } from "@/lib/voice/identity"
import { useWorkProtection } from "./work-protection"
import { COUNTRIES } from "@/lib/patients/countries"
import { NativeSelect } from "@/components/ui/native-select"

export function QuickStart({ onClose, onStarted }: { onClose: () => void; onStarted: (id: string) => void }) {
  const [identity, setIdentity] = useState<QuickIdentity>({
    firstName: "",
    lastName: "",
    noLastName: false,
    dni: "",
    documentType: "dni" as "dni" | "passport" | "other",
    documentCountry: "AR",
    birthDate: "",
    gender: "unknown",
  })
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("")
  const [matches, setMatches] = useState<
    { id: string; full_name: string | null; dni: string | null; birth_date: string | null }[]
  >([])
  const [uncertain, setUncertain] = useState(false)
  const operation = useRef<string | null>(null),
    lock = useRef(false)
  const attempt = useRef<Record<string, unknown> | null>(null)
  useWorkProtection(busy || uncertain || !!identity.firstName || !!identity.lastName)
  async function start(confirmedMatches: string[] = []) {
    if (lock.current) return
    const parsed = quickIdentitySchema.safeParse(identity)
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    lock.current = true
    setBusy(true)
    setError("")
    operation.current ??= crypto.randomUUID()
    attempt.current ??= { operationId: operation.current, identity: parsed.data, confirmedMatches }
    try {
      const r = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(attempt.current),
        signal: AbortSignal.timeout(20000),
      })
      const d = await r.json()
      if (r.status === 409 && d.code === "document_match") {
        setMatches(d.matches)
        attempt.current = null
        setUncertain(false)
        return
      }
      if (!r.ok || !d.consultationId) {
        if (r.status < 500 || d.code === "disabled") {
          attempt.current = null
          setUncertain(false)
        } else setUncertain(true)
        throw Error(d.error || "No se pudo iniciar la consulta")
      }
      setUncertain(false)
      onStarted(d.consultationId)
    } catch (e) {
      if (attempt.current) setUncertain(true)
      setError(e instanceof Error ? e.message : "Inicio sin confirmar")
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy && !uncertain) onClose()
      }}
    >
      <DialogContent className="voice-flow max-h-[90dvh] overflow-y-auto overscroll-contain tone-patient patient-dialog" onInteractOutside={(e) => e.preventDefault()}>
        <DialogTitle className="text-xl text-foreground">Crear ficha e iniciar consulta</DialogTitle>
        <DialogDescription>
          Completá la identidad. Contacto y cobertura pueden cargarse después en la ficha.
        </DialogDescription>
        <fieldset disabled={busy || uncertain} className="space-y-3">
          <label className="block">
            Nombre
            <Input
              value={identity.firstName}
              onChange={(e) => setIdentity({ ...identity, firstName: e.target.value })}
              maxLength={150}
            />
          </label>
          <label className="block">
            Apellido
            <Input
              value={identity.lastName}
              disabled={identity.noLastName}
              onChange={(e) => setIdentity({ ...identity, lastName: e.target.value })}
              maxLength={150}
            />
          </label>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-[var(--brand)]"
              checked={identity.noLastName}
              onChange={(e) =>
                setIdentity({
                  ...identity,
                  noLastName: e.target.checked,
                  lastName: e.target.checked ? "" : identity.lastName,
                })
              }
            />
            Sin apellido
          </label>
          <label className="block">
            Tipo de documento
            <NativeSelect
              className="mt-1"
              value={identity.documentType}
              onChange={(e) =>
                setIdentity({ ...identity, documentType: e.target.value as typeof identity.documentType })
              }
            >
              <option value="dni">Documento nacional</option>
              <option value="passport">Pasaporte</option>
              <option value="other">Otro documento</option>
            </NativeSelect>
          </label>
          <label className="block">
            País emisor
            <NativeSelect
              className="mt-1"
              value={identity.documentCountry}
              onChange={(e) => setIdentity({ ...identity, documentCountry: e.target.value })}
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="block">
            Número de documento
            <Input
              value={identity.dni}
              onChange={(e) => setIdentity({ ...identity, dni: e.target.value })}
              maxLength={50}
            />
          </label>
          <label className="block">
            Nacimiento (necesario si no hay documento)
            <Input
              type="date"
              value={identity.birthDate}
              onChange={(e) => setIdentity({ ...identity, birthDate: e.target.value })}
            />
          </label>
          <div>
            <label htmlFor="quick-patient-gender" className="block">Género</label>
            <NativeSelect
              id="quick-patient-gender"
              className="mt-1"
              value={identity.gender}
              onChange={(e) => setIdentity({ ...identity, gender: e.target.value as QuickIdentity["gender"] })}
            >
              <option value="unknown">No informado</option>
              <option value="female">Femenino</option>
              <option value="male">Masculino</option>
              <option value="non_binary">No binario</option>
              <option value="other">Otro</option>
            </NativeSelect>
          </div>
        </fieldset>
        {!!matches.length && (
          <div className="space-y-2 rounded border border-amber-500 p-3">
            <p>Hay fichas con ese documento. Revisá las coincidencias antes de crear otra.</p>
            {matches.map((m) => (
              <p key={m.id}>
                {m.full_name} · {m.dni} · {m.birth_date || "Nacimiento no cargado"}
              </p>
            ))}
            <Button variant="outline" disabled={busy || uncertain} onClick={onClose}>
              Volver a buscar una ficha
            </Button>
            <Button
              variant="outline"
              disabled={busy || uncertain}
              onClick={() => void start(matches.map((m) => m.id))}
            >
              Verifiqué: crear ficha separada
            </Button>
          </div>
        )}
        {error && (
          <p role="alert">
            {error}
            {uncertain && " Comprobá el mismo intento antes de cambiar los datos."}
          </p>
        )}
        <Button disabled={busy} onClick={() => void start()}>
          {busy ? "Iniciando…" : uncertain ? "Comprobar inicio" : "Crear ficha e iniciar consulta"}
        </Button>
        <Button variant="ghost" disabled={busy || uncertain} onClick={onClose}>
          Volver a buscar paciente
        </Button>
      </DialogContent>
    </Dialog>
  )
}
