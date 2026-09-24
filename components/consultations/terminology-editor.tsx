"use client"
import { useState } from "react"
import type { Terminology } from "@/lib/clinical/terminology"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
export function TerminologyEditor({
  value,
  onChange,
}: {
  value: Terminology | null
  onChange: (v: Terminology | null) => void
}) {
  const [code, setCode] = useState(value?.codigo ?? ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("")
  const manual = () =>
    onChange({
      sistema: "CIE-11-MMS",
      codigo: code,
      descripcion: "",
      version: "2026-01",
      entidad: null,
      estado: "no_verificado",
    })
  async function verify() {
    setBusy(true)
    setError("")
    try {
      const r = await fetch("/api/terminology", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      })
      const d = await r.json()
      if (!r.ok) throw Error(d.error)
      onChange(d.result)
    } catch {
      setError("Catálogo no disponible. Podés guardar sin código o con código manual no verificado.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-2">
      <label>
        CIE-11 MMS · 2026-01 · español
        <Input
          value={code}
          maxLength={200}
          onChange={(e) => {
            setCode(e.target.value)
            onChange(null)
          }}
        />
      </label>
      <Button type="button" variant="outline" disabled={!code || busy} onClick={verify}>
        Verificar código OMS
      </Button>
      <Button type="button" variant="outline" disabled={!code || busy} onClick={manual}>
        Registrar código no verificado
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setCode("")
          onChange(null)
        }}
      >
        Sin código
      </Button>
      <p>
        {value
          ? `${value.sistema} ${value.codigo}: ${value.descripcion} · ${value.estado}`
          : "Sin código seleccionado"}
      </p>
      <p className="text-sm">
        Las expresiones complejas quedan no verificadas. La firma vuelve a comprobar los códigos verificados.
      </p>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
