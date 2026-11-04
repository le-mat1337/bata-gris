"use client"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { Check } from "lucide-react"
import { alternarMarca, cuandoTurno, etiquetaVence, type Dia } from "@/lib/care/hoy"
import type { TonoPersona } from "@/lib/care/personas"
import { useToast } from "../proto/shell"
import { Tag, btnSm } from "../sections/ui"
import type { Fila } from "./datos"

// C1: filas del inicio y de «Tu día de hoy». El color acompaña: la persona va siempre escrita en el título.

const str = (v: unknown) => (typeof v === "string" ? v : "")

export function Punto({ tono }: { tono: TonoPersona }) {
  return <span data-punto aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: tono.strong }} />
}

export const tituloTurno = (f: Fila) => `${str(f.data.especialidad) || str(f.data.medico) || "Turno"} · ${f.persona.nombre}`
export const tituloTramite = (f: Fila) => `${str(f.data.nombre) || "Trámite"} · ${f.persona.nombre}`

/** Una fila: punto, título y detalle a la izquierda; etiqueta y acciones a la derecha (abajo en el celular). */
export function Renglon({ tono, titulo, detalle, extra, href, children }: { tono: TonoPersona; titulo: string; detalle?: ReactNode; extra?: ReactNode; href?: string; children?: ReactNode }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Punto tono={tono} />
        <div className="min-w-0 flex-1">
          <p className="font-medium" style={{ overflowWrap: "anywhere" }}>
            {href ? (
              <Link href={href} className="cuidado-link">
                {titulo}
              </Link>
            ) : (
              titulo
            )}
          </p>
          {detalle && <p className="num text-[0.9375rem] text-care-muted">{detalle}</p>}
        </div>
        {extra}
      </div>
      {children && <div className="mt-2 flex flex-wrap gap-2 pl-[1.375rem]">{children}</div>}
    </li>
  )
}

function useGuardar() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true)
    try {
      await fn()
      toast(ok)
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

type Escribir = (f: Fila, data: Record<string, unknown>) => Promise<void>

/** Turno: «Hoy 10:00». Los de hoy y los que quedaron sin confirmar se tildan con «Se realizó» (CU-07). */
export function TurnoFila({ f, hoy, escribir, modo, href }: { f: Fila; hoy: Dia; escribir: Escribir; modo: "proximo" | "hoy" | "sinConfirmar"; href?: string }) {
  const { busy, run } = useGuardar()
  const titulo = tituloTurno(f)
  const cuando = cuandoTurno(str(f.data.fecha), str(f.data.hora) || null, hoy)
  const realizado = f.data.realizado
  const marcar = (v: boolean) => run(() => escribir(f, { ...f.data, realizado: v }), v ? `Turno marcado como realizado: ${titulo}` : `Turno marcado como no realizado: ${titulo}`)
  const extra =
    modo === "proximo" ? (
      <span className="num text-[0.9375rem] text-care-muted">{cuando}</span>
    ) : realizado === true ? (
      <Tag tone="green" icon={Check}>
        Se realizó
      </Tag>
    ) : null
  return (
    <Renglon tono={f.persona.tono} titulo={titulo} detalle={modo === "proximo" ? undefined : cuando} extra={extra} href={href}>
      {modo !== "proximo" && f.item && realizado !== true && (
        <>
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} aria-label={`Se realizó: ${titulo}`} onClick={() => void marcar(true)}>
            <Check className="h-5 w-5" aria-hidden="true" />
            Se realizó
          </button>
          {modo === "sinConfirmar" && (
            <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={busy} aria-label={`No se realizó: ${titulo}`} onClick={() => void marcar(false)}>
              No se realizó
            </button>
          )}
        </>
      )}
    </Renglon>
  )
}

/** Trámite, estudio o control: lo que vence lleva su plazo; los sin fecha, «Pendiente». Se tilda por hoy (CU-11). */
export function TramiteFila({ f, hoy, escribir, faltan, hechoHoy, conAccion = true, href }: { f: Fila; hoy: Dia; escribir: Escribir; faltan: number | null; hechoHoy: boolean; conAccion?: boolean; href?: string }) {
  const { busy, run } = useGuardar()
  const titulo = tituloTramite(f)
  const tag = hechoHoy ? (
    <Tag tone="green" icon={Check}>
      Hecho hoy
    </Tag>
  ) : faltan === null ? (
    <Tag>Pendiente</Tag>
  ) : (
    <Tag tone={faltan <= 0 ? "amber" : "neutral"}>{etiquetaVence(faltan)}</Tag>
  )
  return (
    <Renglon tono={f.persona.tono} titulo={titulo} extra={tag} href={href}>
      {conAccion && (
        <button
          type="button"
          className={`${hechoHoy ? "cuidado-btn-ghost" : "cuidado-btn-outline"} ${btnSm}`}
          disabled={busy}
          aria-label={`${hechoHoy ? "Quitar la marca" : "Marcar como hecho"}: ${titulo}`}
          onClick={() => void run(() => escribir(f, { ...f.data, marcas: alternarMarca(f.data, hoy) }), hechoHoy ? `Marca de hoy quitada: ${titulo}` : `Marcado como hecho hoy: ${titulo}`)}
        >
          {hechoHoy ? (
            "Quitar la marca"
          ) : (
            <>
              <Check className="h-5 w-5" aria-hidden="true" />
              Marcar como hecho
            </>
          )}
        </button>
      )}
    </Renglon>
  )
}
