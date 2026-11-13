"use client"
// C2b (minuta UX del 29/10, ADR-041): «Avisos para vos» en «Mi perfil». El aviso de la mañana «Tenés N cosas para hoy»
// y el recordatorio del check-in semanal, en los dispositivos de CU-06. Son de la cuidadora: violeta. Todo empieza
// apagado; nada sale hasta que la persona elige un aviso, un dispositivo y guarda.
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useLocale, useTranslations } from "next-intl"
import { BellRing } from "lucide-react"
import { AVISO_DEFECTO, isNoticeReason, type NoticeOverview } from "@/lib/care/avisos"
import { capitalize, weekdayNames } from "@/lib/i18n/format"
import { deviceZone } from "../proto/use-follow"
import { zoneLabel } from "../proto/habit-confirm"
import { Card, CardTitle, ErrorBox, Note, btnSm } from "../sections/ui"
import { pedir, useDispositivo } from "./use-dispositivo"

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
  const t = useTranslations("careReminders"), ti = useTranslations("careInstructions"), locale = useLocale()
  // 0 = domingo, como semanaDia y Date.getDay; con mayúscula inicial («Miércoles»).
  const dias = weekdayNames(locale).map((d) => capitalize(locale, d))
  const failure = (e: unknown) => (e as Error).message || t("forYou.resultUnverified")
  const [data, setData] = useState<NoticeOverview | null>(null), [error, setError] = useState("")
  const [form, setForm] = useState<Form | null>(null), [version, setVersion] = useState<number | null>(null)
  const [name, setName] = useState(""), [saving, setSaving] = useState(false), [aviso, setAviso] = useState("")
  const load = useCallback(async () => {
    try {
      const d = await pedir<NoticeOverview>("/api/care/notices")
      setData(d); setError("")
      return d
    } catch (e) { setError(failure(e)); return null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- `failure` solo traduce el texto del error.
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
      setAviso(!(form.dia || form.semana) ? t("forYou.savedOff") : d && !d.account.enabled ? t("forYou.savedPaused") : t("forYou.saved", { zone: zoneLabel(zona, ti) }))
    } catch (e) { setAviso(failure(e)) } finally { setSaving(false) }
  }
  async function reanudar() {
    if (!data || saving) return
    setSaving(true); setAviso("")
    try {
      await pedir("/api/care/notices", { action: "account", operationId: crypto.randomUUID(), expectedVersion: data.account.version, enabled: true })
      setAviso(t("forYou.resumed"))
      await load()
    } catch (e) { setAviso(failure(e)) } finally { setSaving(false) }
  }

  const listo = Boolean(data?.ready)
  const activos = data?.devices.filter((d) => d.enabled) ?? []
  // Pausa explícita, o una cuenta que nunca decidió y ya tenía avisos de medicación elegidos (C2b no la habilita sola).
  const encendidos = Boolean(data?.preferences && (data.preferences.dia || data.preferences.semana))
  const pausa = Boolean(data && !data.account.enabled && (data.account.version > 0 || encendidos))
  const sinDispositivo = Boolean(form && (form.dia || form.semana) && form.devices.length === 0)
  const zona = data?.preferences?.zona ?? null
  const cuando = (at: string) => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", timeZone: zona ?? undefined }).format(new Date(at))
  const proximos = [...(data?.jobs ?? [])].sort((a, b) => a.at.localeCompare(b.at))
  const check = "mt-1 h-5 w-5 shrink-0 accent-[#5a40ae]"
  const fila = "flex cursor-pointer items-start gap-3 rounded-2xl border border-care-line-strong p-4"
  const nota = "text-[0.9375rem] text-care-muted"
  const alerta = "rounded-2xl bg-care-amber-soft p-3 text-[0.9375rem]"

  return (
    // i18n-ignore: `label` es el id del título (aria-labelledby), no texto visible
    <Card label="avisos" tono="violeta" className="space-y-5 lg:p-7">
      <CardTitle id="avisos" icon={BellRing}>{t("forYou.title")}</CardTitle>
      <p className={nota}>{t("forYou.intro")}</p>
      {error && <ErrorBox onRetry={() => void load()}>{error}</ErrorBox>}
      {!data && !error && <div className="cuidado-skel h-40" aria-hidden="true" />}
      {/* «Mi perfil» habla con vos, como el resto de la interfaz en español; en inglés el texto es el mismo para todos. */}
      {data && !listo && <p className={alerta}>{t("copy.unavailable", { variant: "vos" })}</p>}
      {data?.simulation && <p className={alerta}>{t("simulation")}</p>}
      {pausa && (
        <div role="status" className="space-y-3 rounded-2xl bg-care-purple-soft p-4 text-[0.9375rem]">
          <p className="font-medium">{data!.account.version > 0 ? t("forYou.pausedByYou") : t("forYou.paused")}</p>
          <p>{t("forYou.resumeNote")}</p>
          <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={saving || !listo} onClick={() => void reanudar()}>{t("forYou.resumeAll")}</button>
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
            <h3 className="font-medium">{t("device.thisDevice")}</h3>
            {dispositivo.support && <p className={alerta}>{t(`support.${dispositivo.support}`)}</p>}
            <p className={nota}>
              {t("forYou.linkedState", { linked: dispositivo.vinculado ? "yes" : "no" })} {t("device.permission", { permission: dispositivo.permission })}
            </p>
            {!dispositivo.vinculado && (
              <div>
                <label className="cuidado-label" htmlFor="avisos-nombre">{t("device.name")}</label>
                <input id="avisos-nombre" className="cuidado-field" maxLength={60} placeholder={t("forYou.namePlaceholder")} value={name} disabled={dispositivo.busy} onChange={(e) => setName(e.target.value)} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {!dispositivo.vinculado && (
                <button type="button" className={`cuidado-btn-outline ${btnSm}`} disabled={!listo || dispositivo.busy || Boolean(dispositivo.support) || !dispositivo.prepared || (dispositivo.permission === "denied" && !dispositivo.registration)} onClick={() => void dispositivo.activate(name)}>
                  {dispositivo.registration ? t("device.retryLink") : t("device.activate")}
                </button>
              )}
              {dispositivo.vinculado && <button type="button" className={`cuidado-btn-ghost ${btnSm}`} onClick={() => void dispositivo.probar()}>{t("forYou.test")}</button>}
            </div>
          </div>

          <fieldset disabled={!listo || saving} className="space-y-3">
            <legend className="font-medium">{t("forYou.what")}</legend>
            <label className={fila}>
              <input type="checkbox" className={check} checked={form.dia} onChange={(e) => setForm({ ...form, dia: e.target.checked })} />
              <span>
                <span className="block font-medium">{t("forYou.dailyTitle")}</span>
                <span className={`block ${nota}`}>{t("forYou.dailyHint")}</span>
              </span>
            </label>
            {form.dia && (
              <div className="pl-4">
                <label className="cuidado-label" htmlFor="avisos-dia-hora">{t("forYou.dailyTime")}</label>
                <input id="avisos-dia-hora" type="time" className="cuidado-field num" style={{ maxWidth: "10rem" }} value={form.diaHora} onChange={(e) => e.target.value && setForm({ ...form, diaHora: e.target.value })} />
              </div>
            )}
            <label className={fila}>
              <input type="checkbox" className={check} checked={form.semana} onChange={(e) => setForm({ ...form, semana: e.target.checked })} />
              <span>
                <span className="block font-medium">{t("forYou.weeklyTitle")}</span>
                <span className={`block ${nota}`}>{t("forYou.weeklyHint")}</span>
              </span>
            </label>
            {form.semana && (
              <div className="flex flex-wrap gap-4 pl-4">
                <div>
                  <label className="cuidado-label" htmlFor="avisos-semana-dia">{t("forYou.day")}</label>
                  <select id="avisos-semana-dia" className="cuidado-field" value={form.semanaDia} onChange={(e) => setForm({ ...form, semanaDia: Number(e.target.value) })}>
                    {dias.map((d, i) => <option key={d} value={i}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="cuidado-label" htmlFor="avisos-semana-hora">{t("forYou.weeklyTime")}</label>
                  <input id="avisos-semana-hora" type="time" className="cuidado-field num" style={{ maxWidth: "10rem" }} value={form.semanaHora} onChange={(e) => e.target.value && setForm({ ...form, semanaHora: e.target.value })} />
                </div>
              </div>
            )}
          </fieldset>

          <fieldset disabled={!listo || saving} className="space-y-2">
            <legend className="font-medium">{t("where")}</legend>
            {activos.length === 0 ? (
              <p className={nota} id="avisos-sin-dispositivo">{t("forYou.activateFirst")}</p>
            ) : (
              activos.map((d) => (
                <label key={d.id} className={fila}>
                  <input type="checkbox" className={check} checked={form.devices.includes(d.id)} onChange={(e) => setForm({ ...form, devices: e.target.checked ? [...form.devices, d.id] : form.devices.filter((x) => x !== d.id) })} />
                  <span>
                    <span className="block font-medium">{d.name}</span>
                    <span className={`block ${nota}`}>{d.id === data.currentDevice ? t("device.thisDevice") : t("device.otherDevice")}</span>
                  </span>
                </label>
              ))
            )}
          </fieldset>

          <Note icon={BellRing}>{t("forYou.privacy")}</Note>
          {sinDispositivo && <p className={nota} id="avisos-elegi">{t("forYou.chooseToSave")}</p>}
          <button type="button" className="cuidado-btn w-full sm:w-auto" disabled={!listo || saving || sinDispositivo} aria-describedby={sinDispositivo ? "avisos-elegi" : undefined} onClick={() => void guardar()}>
            {saving ? t("forYou.saving") : t("forYou.save")}
          </button>

          {proximos.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-medium">{t("upcoming")}</h3>
              <ul className="divide-y divide-care-line">
                {proximos.map((j) => (
                  <li key={j.id} className="py-2 text-[0.9375rem]">
                    {cuando(j.at)} · {t(`forYou.kinds.${j.kind}`)} · {data.devices.find((d) => d.id === j.deviceId)?.name ?? t("device.unlinked")} · {t(`states.${j.state}`)}
                    {j.reason ? ` · ${isNoticeReason(j.reason) ? t(`reasons.${j.reason}`) : t("reasons.changed")}` : ""}
                  </li>
                ))}
              </ul>
              <p className={nota}>{t("forYou.acceptedNote")}</p>
            </div>
          )}
        </>
      )}
    </Card>
  )
}
