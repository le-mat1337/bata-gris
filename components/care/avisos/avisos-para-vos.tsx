"use client"
// C2b (minuta UX del 29/10, ADR-041): «Avisos para vos» en «Mi perfil». El aviso de la mañana «Tenés N cosas para hoy»
// y el recordatorio del check-in semanal, en los dispositivos de CU-06. Son de la cuidadora: violeta. Todo empieza
// apagado; nada sale hasta que la persona elige un aviso, un dispositivo y guarda.
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { BellRing } from "lucide-react"
import { AVISO_DEFECTO, noticeReasons, type NoticeKind, type NoticeOverview } from "@/lib/care/avisos"
import { reminderCopy, reminderStates } from "@/lib/care/reminders"
import { deviceZone } from "../proto/use-follow"
import { zoneLabel } from "../proto/habit-confirm"
import { Card, CardTitle, ErrorBox, Note, btnSm } from "../sections/ui"
import { pedir, useDispositivo } from "./use-dispositivo"

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
const TIPO: Record<NoticeKind, string> = { dia: "Tu día", semana: "Check-in" }
type Form = { dia: boolean; diaHora: string; semana: boolean; semanaDia: number; semanaHora: string; devices: string[] }

/** Enlace a la tarjeta desde «Tu día de hoy» y el check-in semanal. */
export function EnlaceAvisos({ children }: { children: string }) {
  return (
    <Link href="/cuidado/perfil#avisos" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
      <BellRing className="h-5 w-5" aria-hidden="true" />
      {children}
    </Link>
  )
}

export function AvisosParaVos() {
  const [data, setData] = useState<NoticeOverview | null>(null), [error, setError] = useState("")
  const [form, setForm] = useState<Form | null>(null), [version, setVersion] = useState<number | null>(null)
  const [name, setName] = useState(""), [saving, setSaving] = useState(false), [aviso, setAviso] = useState("")
  const load = useCallback(async () => {
    try {
      const d = await pedir<NoticeOverview>("/api/care/notices")
      setData(d); setError("")
      return d
    } catch (e) { setError((e as Error).message); return null }
  }, [])
  useEffect(() => { void Promise.resolve().then(load) }, [load])
  const dispositivo = useDispositivo(data, load)
  // El formulario arranca de lo guardado (o apagado, con las horas por defecto) y se rehace cuando cambia la versión.
  useEffect(() => {
    if (!data || version === (data.preferences?.version ?? 0)) return
    const p = data.preferences
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Copia editable de la última versión guardada.
    setForm(p ? { dia: p.dia, diaHora: p.diaHora, semana: p.semana, semanaDia: p.semanaDia, semanaHora: p.semanaHora, devices: p.devices.filter((id) => data.devices.some((d) => d.id === id && d.enabled)) }
      : { dia: false, diaHora: AVISO_DEFECTO.diaHora, semana: false, semanaDia: AVISO_DEFECTO.semanaDia, semanaHora: AVISO_DEFECTO.semanaHora, devices: data.currentDevice ? [data.currentDevice] : [] })
    setVersion(p?.version ?? 0)
  }, [data, version])
  // Un dispositivo recién vinculado queda marcado si todavía no se eligió ninguno.
  useEffect(() => {
    if (!form || !data?.currentDevice || form.devices.length || !data.devices.some((d) => d.id === data.currentDevice && d.enabled)) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Elección por defecto después de activar este dispositivo.
    setForm({ ...form, devices: [data.currentDevice] })
  }, [data, form])

  async function guardar() {
    if (!form || saving) return
    setSaving(true); setAviso("")
    const zona = deviceZone()
    try {
      await pedir("/api/care/notices", { action: "preferences", operationId: crypto.randomUUID(), expectedVersion: version ?? 0, ...form, zona })
      const d = await load()
      // Con la cuenta en pausa no sale nada: no decir «Te avisamos».
      setAviso(!(form.dia || form.semana) ? "Listo. No te vamos a mandar estos avisos." : d && !d.account.enabled ? "Guardamos tus avisos, pero están en pausa. Reanudalos para recibirlos." : `Listo. Te avisamos a la hora de ${zoneLabel(zona)}.`)
    } catch (e) { setAviso((e as Error).message) } finally { setSaving(false) }
  }
  async function reanudar() {
    if (!data || saving) return
    setSaving(true); setAviso("")
    try {
      await pedir("/api/care/notices", { action: "account", operationId: crypto.randomUUID(), expectedVersion: data.account.version, enabled: true })
      setAviso("Listo. Tus avisos vuelven a partir de ahora.")
      await load()
    } catch (e) { setAviso((e as Error).message) } finally { setSaving(false) }
  }

  const listo = Boolean(data?.ready)
  const activos = data?.devices.filter((d) => d.enabled) ?? []
  // Pausa explícita, o una cuenta que nunca decidió y ya tenía avisos de medicación elegidos (C2b no la habilita sola).
  const encendidos = Boolean(data?.preferences && (data.preferences.dia || data.preferences.semana))
  const pausa = Boolean(data && !data.account.enabled && (data.account.version > 0 || encendidos))
  const sinDispositivo = Boolean(form && (form.dia || form.semana) && form.devices.length === 0)
  const zona = data?.preferences?.zona ?? null
  const cuando = (at: string) => new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zona ?? undefined }).format(new Date(at))
  const proximos = [...(data?.jobs ?? [])].sort((a, b) => a.at.localeCompare(b.at))
  const check = "mt-1 h-5 w-5 shrink-0 accent-[#5a40ae]"
  const fila = "flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4"
  const nota = "text-[0.9375rem] text-care-muted"
  const alerta = "rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]"

  return (
    <Card label="avisos" tono="violeta" className="space-y-5 lg:p-7">
      <CardTitle id="avisos" icon={BellRing}>Avisos para vos</CardTitle>
      <p className={nota}>Te avisamos en este teléfono o computadora, aunque BataGris esté cerrada.</p>
      {error && <ErrorBox onRetry={() => void load()}>{error}</ErrorBox>}
      {!data && !error && <div className="cuidado-skel h-40" aria-hidden="true" />}
      {data && !listo && <p className={alerta}>{reminderCopy("unavailable", "es-AR")}</p>}
      {data?.simulation && <p className={alerta}>Prueba local: transporte y suscripción simulados. No acredita entrega externa.</p>}
      {pausa && (
        <div role="status" className="space-y-3 rounded-2xl bg-care-purple-soft p-4 text-[0.9375rem]">
          <p className="font-medium">{data!.account.version > 0 ? "Pausaste todos tus avisos." : "Tus avisos están en pausa."}</p>
          <p>Reanudar también vuelve a encender los avisos de medicación que tengas elegidos.</p>
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={saving || !listo} onClick={() => void reanudar()}>Reanudar todos mis avisos</button>
        </div>
      )}
      {(dispositivo.message || aviso) && (
        <div role="status" className="rounded-2xl bg-care-purple-soft p-4 text-[0.9375rem]">
          {aviso && <p>{aviso}</p>}
          {dispositivo.message && <p>{dispositivo.message}</p>}
        </div>
      )}
      {data && form && (
        <>
          <div className="space-y-3">
            <h3 className="font-medium">Este dispositivo</h3>
            {dispositivo.support && <p className={alerta}>{dispositivo.support}</p>}
            <p className={nota}>
              {dispositivo.vinculado ? "Vinculado y comprobado." : "Todavía no está vinculado."} Permiso del navegador: {dispositivo.permission === "granted" ? "concedido" : dispositivo.permission === "denied" ? "denegado" : "pendiente"}.
            </p>
            {!dispositivo.vinculado && (
              <div>
                <label className="cuidado-label" htmlFor="avisos-nombre">Nombre de este dispositivo</label>
                <input id="avisos-nombre" className="cuidado-field" maxLength={60} placeholder="ej: Mi teléfono" value={name} disabled={dispositivo.busy} onChange={(e) => setName(e.target.value)} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {!dispositivo.vinculado && (
                <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!listo || dispositivo.busy || Boolean(dispositivo.support) || !dispositivo.prepared || (dispositivo.permission === "denied" && !dispositivo.registration)} onClick={() => void dispositivo.activate(name)}>
                  {dispositivo.registration ? "Comprobar o reintentar vinculación" : "Activar avisos en este dispositivo"}
                </button>
              )}
              {dispositivo.vinculado && <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={() => void dispositivo.probar()}>Probar un aviso</button>}
            </div>
          </div>

          <fieldset disabled={!listo || saving} className="space-y-3">
            <legend className="font-medium">Qué te avisamos</legend>
            <label className={fila}>
              <input type="checkbox" className={check} checked={form.dia} onChange={(e) => setForm({ ...form, dia: e.target.checked })} />
              <span>
                <span className="block font-medium">Cada mañana, cuántas cosas tenés para hoy</span>
                <span className={`block ${nota}`}>«Tenés 4 cosas para hoy.» Si no hay nada pendiente, no te avisamos.</span>
              </span>
            </label>
            {form.dia && (
              <div className="pl-4">
                <label className="cuidado-label" htmlFor="avisos-dia-hora">Hora del aviso de la mañana</label>
                <input id="avisos-dia-hora" type="time" className="cuidado-field num" style={{ maxWidth: "10rem" }} value={form.diaHora} onChange={(e) => e.target.value && setForm({ ...form, diaHora: e.target.value })} />
              </div>
            )}
            <label className={fila}>
              <input type="checkbox" className={check} checked={form.semana} onChange={(e) => setForm({ ...form, semana: e.target.checked })} />
              <span>
                <span className="block font-medium">Recordatorio del check-in semanal</span>
                <span className={`block ${nota}`}>«¿Cómo fue tu semana?» Si ya lo hiciste esa semana, no te avisamos.</span>
              </span>
            </label>
            {form.semana && (
              <div className="flex flex-wrap gap-4 pl-4">
                <div>
                  <label className="cuidado-label" htmlFor="avisos-semana-dia">Día</label>
                  <select id="avisos-semana-dia" className="cuidado-field" value={form.semanaDia} onChange={(e) => setForm({ ...form, semanaDia: Number(e.target.value) })}>
                    {DIAS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="cuidado-label" htmlFor="avisos-semana-hora">Hora del recordatorio</label>
                  <input id="avisos-semana-hora" type="time" className="cuidado-field num" style={{ maxWidth: "10rem" }} value={form.semanaHora} onChange={(e) => e.target.value && setForm({ ...form, semanaHora: e.target.value })} />
                </div>
              </div>
            )}
          </fieldset>

          <fieldset disabled={!listo || saving} className="space-y-2">
            <legend className="font-medium">¿Dónde te avisamos?</legend>
            {activos.length === 0 ? (
              <p className={nota} id="avisos-sin-dispositivo">Activá este dispositivo para elegir dónde te avisamos.</p>
            ) : (
              activos.map((d) => (
                <label key={d.id} className={fila}>
                  <input type="checkbox" className={check} checked={form.devices.includes(d.id)} onChange={(e) => setForm({ ...form, devices: e.target.checked ? [...form.devices, d.id] : form.devices.filter((x) => x !== d.id) })} />
                  <span>
                    <span className="block font-medium">{d.name}</span>
                    <span className={`block ${nota}`}>{d.id === data.currentDevice ? "Este dispositivo" : "Otro dispositivo vinculado"}</span>
                  </span>
                </label>
              ))
            )}
          </fieldset>

          <Note icon={BellRing}>El aviso no muestra nombres ni datos de salud: solo cuántas cosas tenés para hoy o la invitación al check-in.</Note>
          {sinDispositivo && <p className={nota} id="avisos-elegi">Elegí al menos un dispositivo para guardar.</p>}
          <button type="button" className="cuidado-btn w-full sm:w-auto" disabled={!listo || saving || sinDispositivo} aria-describedby={sinDispositivo ? "avisos-elegi" : undefined} onClick={() => void guardar()}>
            {saving ? "Guardando…" : "Guardar avisos"}
          </button>

          {proximos.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-medium">Próximos avisos</h3>
              <ul className="divide-y divide-care-line">
                {proximos.map((j) => (
                  <li key={j.id} className="py-2 text-[0.9375rem]">
                    {cuando(j.at)} · {TIPO[j.kind]} · {data.devices.find((d) => d.id === j.deviceId)?.name ?? "Dispositivo desvinculado"} · {reminderStates[j.state]}
                    {j.reason ? ` · ${noticeReasons[j.reason] ?? "La configuración cambió"}` : ""}
                  </li>
                ))}
              </ul>
              <p className={nota}>«Aceptado por el servicio» quiere decir que el servicio de avisos recibió el pedido, no que alguien lo vio. Cada aviso vale quince minutos: si el teléfono está sin conexión a esa hora, ese aviso no llega.</p>
            </div>
          )}
        </>
      )}
    </Card>
  )
}
