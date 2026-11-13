"use client"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { Check } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { alternarMarca, cuandoTurno, etiquetaVence, type Dia } from "@/lib/care/hoy"
import { textoCatalogo } from "@/lib/care/catalogos"
import type { AppLocale } from "@/lib/i18n/config"
import type { Translator } from "@/lib/i18n/types"
import type { TonoPersona } from "@/lib/care/personas"
import { useToast } from "../proto/shell"
import { Tag, btnSm } from "../sections/ui"
import type { Fila } from "./datos"

// C1: filas del inicio y de «Tu día de hoy». El color acompaña: la persona va siempre escrita en el título.

const str = (v: unknown) => (typeof v === "string" ? v : "")

export function Punto({ tono }: { tono: TonoPersona }) {
  return <span data-punto aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: tono.strong }} />
}

/** Especialidad (en el idioma de la pantalla) o médico del turno; vacío si no tiene ninguno. */
export const queTurno = (f: Fila, locale: AppLocale) => (str(f.data.especialidad) ? textoCatalogo(locale, "especialidades", str(f.data.especialidad)) : str(f.data.medico))
export const tituloTurno = (f: Fila, t: Translator<"careToday">, locale: AppLocale) => `${queTurno(f, locale) || t("rows.appointment")} · ${f.persona.nombre}`
export const tituloTramite = (f: Fila, t: Translator<"careToday">) => `${str(f.data.nombre) || t("rows.paperwork")} · ${f.persona.nombre}`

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
  const t = useTranslations("careToday")
  const locale = useLocale()
  const { busy, run } = useGuardar()
  const titulo = tituloTurno(f, t, locale)
  const cuando = cuandoTurno(str(f.data.fecha), str(f.data.hora) || null, hoy, t, locale)
  const realizado = f.data.realizado
  const marcar = (v: boolean) => run(() => escribir(f, { ...f.data, realizado: v }), v ? t("rows.markedTookPlace", { title: titulo }) : t("rows.markedDidNotTakePlace", { title: titulo }))
  const extra =
    modo === "proximo" ? (
      <span className="num text-[0.9375rem] text-care-muted">{cuando}</span>
    ) : realizado === true ? (
      <Tag tone="green" icon={Check}>
        {t("rows.tookPlace")}
      </Tag>
    ) : null
  return (
    <Renglon tono={f.persona.tono} titulo={titulo} detalle={modo === "proximo" ? undefined : cuando} extra={extra} href={href}>
      {modo !== "proximo" && f.item && realizado !== true && (
        <>
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={busy} aria-label={t("rows.tookPlaceFor", { title: titulo })} onClick={() => void marcar(true)}>
            <Check className="h-5 w-5" aria-hidden="true" />
            {t("rows.tookPlace")}
          </button>
          {modo === "sinConfirmar" && (
            <button type="button" className={`cuidado-btn-ghost ${btnSm}`} disabled={busy} aria-label={t("rows.didNotTakePlaceFor", { title: titulo })} onClick={() => void marcar(false)}>
              {t("rows.didNotTakePlace")}
            </button>
          )}
        </>
      )}
    </Renglon>
  )
}

/** Trámite, estudio o control: lo que vence lleva su plazo; los sin fecha, «Pendiente». Se tilda por hoy (CU-11). */
export function TramiteFila({ f, hoy, escribir, faltan, hechoHoy, conAccion = true, href }: { f: Fila; hoy: Dia; escribir: Escribir; faltan: number | null; hechoHoy: boolean; conAccion?: boolean; href?: string }) {
  const t = useTranslations("careToday")
  const { busy, run } = useGuardar()
  const titulo = tituloTramite(f, t)
  const tag = hechoHoy ? (
    <Tag tone="green" icon={Check}>
      {t("rows.doneToday")}
    </Tag>
  ) : faltan === null ? (
    <Tag>{t("rows.pending")}</Tag>
  ) : (
    <Tag tone={faltan <= 0 ? "amber" : "neutral"}>{etiquetaVence(faltan, t)}</Tag>
  )
  return (
    <Renglon tono={f.persona.tono} titulo={titulo} extra={tag} href={href}>
      {conAccion && (
        <button
          type="button"
          className={`${hechoHoy ? "cuidado-btn-ghost" : "cuidado-btn-outline"} ${btnSm}`}
          disabled={busy}
          aria-label={hechoHoy ? t("rows.unmarkFor", { title: titulo }) : t("rows.markDoneFor", { title: titulo })}
          onClick={() => void run(() => escribir(f, { ...f.data, marcas: alternarMarca(f.data, hoy) }), hechoHoy ? t("rows.unmarked", { title: titulo }) : t("rows.markedDone", { title: titulo }))}
        >
          {hechoHoy ? (
            t("rows.unmark")
          ) : (
            <>
              <Check className="h-5 w-5" aria-hidden="true" />
              {t("rows.markDone")}
            </>
          )}
        </button>
      )}
    </Renglon>
  )
}
