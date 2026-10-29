"use client"
import Link from "next/link"
import { LifeBuoy, Phone } from "lucide-react"
import { recursosDe } from "@/lib/care/location"
import { Card, CardTitle, btnSm } from "./ui"

// CU-10: recursos de apoyo según el país del perfil (lib/care/content/recursos_apoyo.json). Solo se
// muestran líneas verificadas; Bata Gris no atiende ni deriva: son teléfonos para llamar.
const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`
export function RecursosApoyo({ pais, id = "recursos" }: { pais: string | null | undefined; id?: string }) {
  const r = recursosDe(pais)
  return (
    <Card label={id} className="space-y-3">
      <CardTitle id={id} icon={LifeBuoy}>
        {r.pais ? `Recursos de apoyo en ${r.pais}` : "Recursos de apoyo"}
      </CardTitle>
      {r.emergencia ? (
        <>
          <p className="text-[0.9375rem]">
            Si estás en peligro o sentís que podés hacerte daño, llamá ya a {r.emergencia.nombre.toLowerCase()}.
          </p>
          <a href={tel(r.emergencia.numero)} className={`cuidado-btn ${btnSm} w-full sm:w-auto`}>
            <Phone className="h-5 w-5" aria-hidden="true" />
            Llamar al {r.emergencia.numero}
          </a>
          {r.lineas.length > 0 && (
            <ul className="divide-y divide-care-line" aria-label={`Líneas de ayuda en ${r.pais}`}>
              {r.lineas.map((l) => (
                <li key={l.numero} className="space-y-1 py-3">
                  <p className="font-medium">{l.nombre}</p>
                  <p className="text-[0.9375rem] text-care-muted">{l.detalle}</p>
                  <a href={tel(l.numero)} className={`cuidado-btn-outline ${btnSm}`}>
                    <Phone className="h-5 w-5" aria-hidden="true" />
                    {l.numero}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="text-[0.9375rem]">
          Si estás en peligro, llamá al número de emergencias de tu zona{pais ? "" : " (en Argentina, 911)"}.{" "}
          {pais ? "Todavía no tenemos líneas de ayuda cargadas para tu país." : "Completá tu país en Mi perfil para ver las líneas de ayuda de donde vivís."}
        </p>
      )}
      <Link href="/cuidado/perfil" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
        {pais ? "Cambiar mi país" : "Completar mi país"}
      </Link>
    </Card>
  )
}
