"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { enviarConsulta, type EstadoConsulta } from "@/app/(web)/actions"
import type { Contenido } from "@/lib/web/contenido"
import { PERFILES, type Perfil } from "@/lib/web/consulta"
import { MascotaWeb } from "./imagenes"

const ORDEN: Perfil[] = ["profesional", "familiar", "empresa"]
const INICIAL: EstadoConsulta = { ok: false }

/**
 * Formulario «Soy…» (brief, sección 5). Los errores llegan del servidor, ya traducidos; sin validación nativa del
 * navegador. Los textos del brief llegan por props (FORMULARIO del idioma del pedido); los rótulos, de «web.form».
 */
export function ConsultaForm({ textos: FORMULARIO }: { textos: Contenido["FORMULARIO"] }) {
  const t = useTranslations("web.form")
  const [estado, accion, pendiente] = useActionState(enviarConsulta, INICIAL)
  const [perfil, setPerfil] = useState<Perfil>("profesional")
  const marca = useRef<HTMLInputElement>(null)
  const inicio = useRef(0)
  const enviando = useRef(false)
  const gracias = useRef<HTMLHeadingElement>(null)
  const errores = estado.errores ?? {}
  const valores = estado.valores ?? {}

  // Marca de tiempo al mostrarse: un envío en menos de 3 s es de un bot.
  useEffect(() => {
    inicio.current = Date.now()
    if (marca.current) marca.current.value = String(inicio.current)
  }, [])
  // Cada respuesta libera el envío; con errores, el foco va al primer campo marcado; con éxito, al «¡Gracias!».
  useEffect(() => {
    enviando.current = false
    // El reset de React también vacía la marca de tiempo: vuelve la del primer render.
    if (marca.current && inicio.current) marca.current.value = String(inicio.current)
    if (estado.ok) return gracias.current?.focus()
    const primero = [...PERFILES[perfil].campos.map((c) => c.name), "mensaje", "robot"].find((n) => estado.errores?.[n])
    if (primero) document.getElementById(`web-${primero}`)?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo ante una respuesta nueva, no al cambiar de perfil.
  }, [estado])

  if (estado.ok)
    return (
      <div className="web-gracias" role="status">
        <MascotaWeb alt="" />
        <h3 ref={gracias} tabIndex={-1}>
          {FORMULARIO.gracias.titulo}
        </h3>
        <p>{FORMULARIO.gracias.texto}</p>
      </div>
    )

  const describir = (name: string, ayuda?: boolean) => [errores[name] && `web-${name}-error`, ayuda && `web-${name}-ayuda`].filter(Boolean).join(" ") || undefined
  return (
    <form
      action={accion}
      noValidate
      onSubmit={(e) => {
        // Doble clic: el segundo envío no sale mientras el primero está en curso.
        if (enviando.current) return e.preventDefault()
        enviando.current = true
      }}
    >
      {estado.aviso && (
        <p className="web-aviso" role="alert">
          {estado.aviso}
        </p>
      )}
      <fieldset className="web-seg">
        <legend>{FORMULARIO.soy}</legend>
        <div>
          {ORDEN.map((p) => (
            <label key={p}>
              <input type="radio" name="perfil" value={p} checked={perfil === p} onChange={() => setPerfil(p)} />
              <span>{t(`profiles.${p}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="web-grid2">
        {PERFILES[perfil].campos.map((c) => (
          <div key={c.name} className="web-campo">
            <label htmlFor={`web-${c.name}`}>{t(`fields.${c.name}`)}</label>
            <input
              id={`web-${c.name}`}
              name={c.name}
              type={c.tipo ?? "text"}
              inputMode={c.tipo === "number" ? "numeric" : undefined}
              autoComplete={c.autocomplete ?? "off"}
              aria-required={c.obligatorio || undefined}
              aria-invalid={errores[c.name] ? true : undefined}
              aria-describedby={describir(c.name, c.ayuda)}
              maxLength={c.name === "nombre" || c.name === "empresa" ? 120 : 200}
              defaultValue={valores[c.name] ?? ""}
            />
            {c.ayuda && (
              <p id={`web-${c.name}-ayuda`} className="web-ayuda">
                {FORMULARIO.sinSalud}
              </p>
            )}
            {errores[c.name] && (
              <p id={`web-${c.name}-error`} className="web-error">
                {errores[c.name]}
              </p>
            )}
          </div>
        ))}
      </div>
      <div className="web-campo">
        <label htmlFor="web-mensaje">{FORMULARIO.mensaje}</label>
        <textarea id="web-mensaje" name="mensaje" rows={3} maxLength={1000} defaultValue={valores.mensaje ?? ""} aria-invalid={errores.mensaje ? true : undefined} aria-describedby={describir("mensaje")} />
        {errores.mensaje && (
          <p id="web-mensaje-error" className="web-error">
            {errores.mensaje}
          </p>
        )}
      </div>
      {/* Campo trampa: invisible para las personas; los bots lo completan. */}
      <div className="web-trampa" aria-hidden="true">
        <label htmlFor="web-sitio">{t("honeypot")}</label>
        <input id="web-sitio" name="sitio" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <input ref={marca} type="hidden" name="t" defaultValue="" />
      <div className="web-robot">
        <input id="web-robot" name="robot" type="checkbox" defaultChecked={valores.robot === "on"} aria-invalid={errores.robot ? true : undefined} aria-describedby={describir("robot")} />
        <label htmlFor="web-robot">{FORMULARIO.robot}</label>
      </div>
      {errores.robot && (
        <p id="web-robot-error" className="web-error">
          {errores.robot}
        </p>
      )}
      <p className="web-privacidad">
        {FORMULARIO.privacidad} <Link href="/privacidad">{FORMULARIO.privacidadEnlace}</Link>.
      </p>
      <button type="submit" className="web-btn web-enviar" disabled={pendiente}>
        {pendiente ? FORMULARIO.enviando : FORMULARIO.enviar}
      </button>
    </form>
  )
}
