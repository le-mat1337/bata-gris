"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Check } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"
import { collator } from "@/lib/i18n/format"
import { GENEROS, GUSTOS, opcionesCatalogo } from "@/lib/care/catalogos"
import { nombrePais } from "@/lib/care/location"
import { firstName } from "./people"
import { usePersonalProfile } from "./profile"
import { useToast } from "./shell"
import { usePeople } from "./personal"
import { AccessHead, MarcaFrame } from "../frame/pieces"
import { PageHead, ScreenBody } from "../sections/ui"
import { personTone } from "../frame/care-frame"
import { lugarDe } from "@/lib/care/personal"
import { NuevaPersona } from "../sections/person-form"
import { InstallProfileCard } from "../install-card"

import { MONEDAS, monedaDe } from "@/lib/care/monedas"
import { AvisosParaVos } from "../avisos/avisos-para-vos"
// ADR-042: el país, el género y los gustos se guardan en español (PAIS_MONEDA y recursos_apoyo.json se indexan por el
// nombre del país); cada idioma los muestra con su texto (nombrePais, textoCatalogo).
// i18n-ignore: valores guardados del perfil, se muestran con nombrePais
const PAISES_AMERICA = ["Argentina", "Bolivia", "Brasil", "Chile", "Colombia", "Costa Rica", "Cuba", "Ecuador", "El Salvador", "Guatemala", "Honduras", "México", "Nicaragua", "Panamá", "Paraguay", "Perú", "Puerto Rico", "República Dominicana", "Uruguay", "Venezuela"]
// i18n-ignore: valores guardados del perfil
const PAISES_FIN = ["España", "Estados Unidos"]
const PAIS_OTRO = "Otro"

/** Países para elegir: los de América por orden alfabético del idioma (la lista ya está ordenada en español), después
 *  España y Estados Unidos; «Otro» va aparte, al final. */
function opcionesPais(locale: AppLocale) {
  const orden = collator(locale)
  const de = (lista: string[]) => lista.map((valor) => ({ valor, texto: nombrePais(locale, valor) }))
  const america = de(PAISES_AMERICA)
  return [...(locale === DEFAULT_LOCALE ? america : america.sort((a, b) => orden.compare(a.texto, b.texto))), ...de(PAISES_FIN)]
}
/** Nombre de la moneda: en español, el de MONEDAS (como siempre); en otro idioma, el de Intl por su código. */
function nombreMoneda(locale: AppLocale, codigo: string) {
  if (locale === DEFAULT_LOCALE) return MONEDAS[codigo].nombre
  try {
    return new Intl.DisplayNames(locale, { type: "currency" }).of(codigo) ?? MONEDAS[codigo].nombre
  } catch {
    return MONEDAS[codigo].nombre
  }
}

/** Fecha escrita en día, mes y año: válida, del pasado y de hasta 120 años. */
function birth(d: string, m: string, a: string) {
  if (!d && !m && !a) return { state: "empty" as const }
  const [dd, mm, yy] = [Number(d), Number(m), Number(a)]
  const date = new Date(yy, mm - 1, dd, 12)
  const valid = /^\d{1,2}$/.test(d) && /^\d{1,2}$/.test(m) && /^\d{4}$/.test(a) && date.getFullYear() === yy && date.getMonth() === mm - 1 && date.getDate() === dd
  if (!valid) return { state: "invalid" as const }
  const hoy = new Date()
  let edad = hoy.getFullYear() - yy
  if (hoy.getMonth() < mm - 1 || (hoy.getMonth() === mm - 1 && hoy.getDate() < dd)) edad--
  if (edad < 0 || edad > 120) return { state: "invalid" as const }
  return { state: "ok" as const, edad, iso: `${a}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}` }
}

function Steps({ step }: { step: 1 | 2 }) {
  const t = useTranslations("careOnboarding.registro")
  const dot = (k: 1 | 2, label: string) => (
    <li className="flex items-center gap-2" aria-current={k === step ? "step" : undefined}>
      <span className={`grid h-7 w-7 place-items-center rounded-full text-[0.8125rem] font-medium ${k === step ? "bg-care-purple-ink text-white" : k < step ? "bg-care-green-soft text-care-green-ink" : "bg-care-bg2 text-care-muted"}`} aria-hidden="true">
        {k < step ? <Check className="h-4 w-4" /> : k}
      </span>
      <span className={`text-[0.9375rem] ${k === step ? "font-medium" : "text-care-muted"}`}>
        {label}
        {k < step && <span className="sr-only">{t("stepDone")}</span>}
      </span>
    </li>
  )
  return (
    <ol className="flex flex-wrap items-center gap-3" aria-label={t("stepsLabel", { step })}>
      {dot(1, t("stepBasics"))}
      <li aria-hidden="true" className="h-px w-8 bg-care-line-strong" />
      {dot(2, t("stepLikes"))}
    </ol>
  )
}

/* sc-registro (750–873): «Contanos sobre vos» en dos pasos, guardado en el perfil privado. */
export function Registro({ nuevo }: { nuevo: boolean }) {
  const t = useTranslations("careOnboarding.registro")
  const locale = useLocale()
  const { name } = usePeople()
  const profile = usePersonalProfile(true)
  const toast = useToast()
  const router = useRouter()
  const [step, setStep] = useState<1 | 2>(1)
  const [v, setV] = useState({ d: "", m: "", a: "", genero: "", pais: "", moneda: "", ciudad: "", profesion: "" })
  const [gustos, setGustos] = useState<string[]>([])
  const [otro, setOtro] = useState("")
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const [nombre, setNombre] = useState<string | null>(null)
  const nombreValue = nombre ?? name ?? ""
  const nombreOk = nombreValue.trim().length >= 2 && nombreValue.trim().length <= 120
  // La precarga llega por red: nunca pisa lo que la persona ya empezó a escribir.
  const edited = useRef(false)
  const touch = () => {
    edited.current = true
  }
  useEffect(() => {
    const p = profile.data
    if (!p || edited.current) return
    const [a, m, d] = (p.nacimiento ?? "").split("-")
    // Precarga del formulario cuando llega el perfil guardado (una vez por lectura).
    setV({ d: d ? String(Number(d)) : "", m: m ? String(Number(m)) : "", a: a ?? "", genero: p.genero ?? "", pais: p.pais ?? "", moneda: p.moneda ?? "", ciudad: p.ciudad ?? "", profesion: p.profesion ?? "" })
    setGustos(p.gustos ?? [])
    setOtro(p.otroGusto ?? "")
  }, [profile.data])
  const fecha = birth(v.d.trim(), v.m.trim(), v.a.trim())
  const done = nuevo ? "/cuidado/bienvenida" : "/cuidado"
  async function finish() {
    setBusy(true)
    try {
      // CU-10: el nombre visible se corrige desde acá; lo ven los integrantes de tus círculos.
      if (nombre !== null && nombre.trim() !== (name ?? "")) {
        const r = await fetch("/api/care/profile/name", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nombre.trim() }) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw Error(d.error || t("nameSaveError"))
      }
      await profile.save({
        nacimiento: fecha.state === "ok" ? fecha.iso : (profile.data?.nacimiento ?? null),
        genero: v.genero || null,
        pais: v.pais || null,
        moneda: v.moneda || null,
        ciudad: v.ciudad.trim(),
        profesion: v.profesion.trim(),
        gustos,
        otroGusto: otro.trim(),
      })
      router.push(done)
    } catch (e) {
      toast((e as Error).message, "error")
      setBusy(false)
    }
  }
  const dateField = (key: "d" | "m" | "a", label: string, width: string, max: number) => (
    <label className="block">
      <span className="block text-[0.875rem] text-care-muted">{label}</span>
      <input
        className="cuidado-field num text-center"
        style={{ width }}
        inputMode="numeric"
        autoComplete={key === "d" ? "bday-day" : key === "m" ? "bday-month" : "bday-year"}
        maxLength={max}
        value={v[key]}
        aria-invalid={tried && fecha.state === "invalid" ? true : undefined}
        aria-describedby="r-fecha-estado"
        onChange={(e) => (touch(), setV((x) => ({ ...x, [key]: e.target.value.replace(/\D/g, "") })))}
      />
    </label>
  )
  // L9 (mockup 24): editar el perfil es una pantalla del portal, en dos columnas en escritorio; el del primer
  // ingreso sigue fuera del marco, con el panel de marca.
  const body = (
    <>
      <Steps step={step} />
      {step === 1 ? (
        <form
          className={nuevo ? "space-y-5" : "grid gap-x-8 gap-y-5 lg:grid-cols-2"}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            setTried(true)
            if (fecha.state !== "invalid" && nombreOk) setStep(2)
          }}
        >
          <div>
            <label className="cuidado-label" htmlFor="r-nombre">
              {t("nameLabel")}
            </label>
            <input id="r-nombre" className="cuidado-field" autoComplete="name" maxLength={120} value={nombreValue} aria-invalid={tried && !nombreOk ? true : undefined} aria-describedby="r-nombre-ayuda" onChange={(e) => (touch(), setNombre(e.target.value))} />
            <p id="r-nombre-ayuda" className={`cuidado-hint mt-1.5 ${tried && !nombreOk ? "!text-care-danger-ink" : ""}`}>
              {tried && !nombreOk ? t("nameError") : t("nameHelp")}
            </p>
          </div>
          <fieldset>
            <legend className="cuidado-label">{t("birth")}</legend>
            <div className="flex flex-wrap items-end gap-2">
              {dateField("d", t("day"), "4rem", 2)}
              {dateField("m", t("month"), "4rem", 2)}
              {dateField("a", t("year"), "6rem", 4)}
              <p id="r-fecha-estado" className={`pb-3 text-[0.9375rem] ${tried && fecha.state === "invalid" ? "text-care-danger-ink" : "text-care-muted"}`} aria-live="polite">
                {fecha.state === "ok" ? t("age", { age: fecha.edad }) : tried && fecha.state === "invalid" ? t("dateError") : ""}
              </p>
            </div>
          </fieldset>
          <fieldset className="lg:col-span-2">
            <legend className="cuidado-label">{t("gender")}</legend>
            <div className="flex flex-wrap gap-2">
              {opcionesCatalogo(locale, "generos", GENEROS).map(({ valor: g, texto }) => (
                <label key={g} className={`cuidado-chip relative border has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-care-purple ${v.genero === g ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}>
                  <input type="radio" name="genero" value={g} checked={v.genero === g} onChange={() => (touch(), setV((x) => ({ ...x, genero: g })))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                  {v.genero === g && <Check className="h-4 w-4" aria-hidden="true" />}
                  {texto}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="cuidado-label" htmlFor="r-p">
              {t("country")}
            </label>
            <select id="r-p" className="cuidado-field" value={v.pais} onChange={(e) => (touch(), setV((x) => ({ ...x, pais: e.target.value })))}>
              <option value="">{t("chooseCountry")}</option>
              {opcionesPais(locale).map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.texto}
                </option>
              ))}
              <option value={PAIS_OTRO}>{t("countryOther")}</option>
            </select>
          </div>
          {/* C4 (ADR-040): los gastos se anotan en la moneda del país; acá se puede elegir otra. */}
          <div>
            <label className="cuidado-label" htmlFor="r-moneda">
              {t("currency")}
            </label>
            <select id="r-moneda" className="cuidado-field" value={v.moneda} onChange={(e) => (touch(), setV((x) => ({ ...x, moneda: e.target.value })))}>
              <option value="">{t("currencyByCountry", { currency: nombreMoneda(locale, monedaDe({ pais: v.pais })) })}</option>
              {Object.entries(MONEDAS).map(([codigo, m]) => (
                <option key={codigo} value={codigo}>{`${nombreMoneda(locale, codigo)} (${m.simbolo.trim()})`}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="cuidado-label" htmlFor="r-ciudad">
              {t("city")}
            </label>
            <input id="r-ciudad" className="cuidado-field" autoComplete="address-level2" placeholder={t("cityPlaceholder")} maxLength={80} aria-describedby="r-ciudad-ayuda" value={v.ciudad} onChange={(e) => (touch(), setV((x) => ({ ...x, ciudad: e.target.value })))} />
            <p id="r-ciudad-ayuda" className="cuidado-hint mt-1.5">
              {t("cityHelp")}
            </p>
          </div>
          <div>
            <label className="cuidado-label" htmlFor="r-pr">
              {t("job")}
            </label>
            <input id="r-pr" className="cuidado-field" placeholder={t("jobPlaceholder")} maxLength={120} value={v.profesion} onChange={(e) => (touch(), setV((x) => ({ ...x, profesion: e.target.value })))} />
          </div>
          {/* Hasta leer el perfil guardado no se puede guardar encima (evita un conflicto de versión). */}
          <div className="flex items-end lg:justify-end">
            <button type="submit" className={`cuidado-btn w-full ${nuevo ? "" : "lg:w-auto"}`} disabled={!profile.data} aria-busy={!profile.data || undefined}>
              {t("continue")}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </form>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault()
            void finish()
          }}
        >
          <fieldset>
            <legend className="cuidado-label">{t("likes")}</legend>
            <p className="cuidado-hint mb-3">{t("likesHelp")}</p>
            <div className="flex flex-wrap gap-2">
              {opcionesCatalogo(locale, "gustos", GUSTOS).map(({ valor: g, texto }) => {
                const on = gustos.includes(g)
                return (
                  <button type="button" key={g} aria-pressed={on} onClick={() => (touch(), setGustos((x) => (on ? x.filter((y) => y !== g) : [...x, g])))} className={`cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`}>
                    {on && <Check className="h-4 w-4" aria-hidden="true" />}
                    {texto}
                  </button>
                )
              })}
            </div>
          </fieldset>
          <div>
            <label className="cuidado-label" htmlFor="r-otro">
              {t("more")}
            </label>
            <input id="r-otro" className="cuidado-field" placeholder={t("morePlaceholder")} maxLength={200} value={otro} onChange={(e) => (touch(), setOtro(e.target.value))} />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" className="cuidado-btn-outline" disabled={busy} onClick={() => setStep(1)}>
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              {t("back")}
            </button>
            <button type="submit" className="cuidado-btn flex-1" disabled={busy || !profile.data} aria-busy={busy || undefined}>
              {busy ? t("saving") : nuevo ? t("startTrial") : t("save")}
              {!busy && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
          <button type="button" className="cuidado-btn-ghost mx-auto flex" disabled={busy} onClick={() => router.push(done)}>
            {t("skip")}
          </button>
        </form>
      )}
    </>
  )
  if (nuevo)
    return (
      <MarcaFrame>
        <AccessHead title={t("newTitle")} sub={t("newSub")} center={false} />
        {body}
      </MarcaFrame>
    )
  return (
    <ScreenBody>
      <PageHead title={t("profileTitle")} sub={t("profileSub")} />
      <section aria-label={t("yourData")} className="cuidado-card cuidado-card-sec space-y-6 p-5 lg:p-7">
        {body}
      </section>
      <AvisosParaVos />
      <InstallProfileCard />
    </ScreenBody>
  )
}

/* sc-bienvenida (876–887): más corta y sin género fijo (mockup 15). */
export function Bienvenida() {
  const t = useTranslations("careOnboarding.welcome")
  const { name } = usePeople()
  const profile = usePersonalProfile(true)
  const fn = name ? firstName(name) : ""
  const prof = profile.data?.profesion?.trim()
  return (
    <MarcaFrame>
      <div className="space-y-4">
        <p className="cuidado-brand">Bata Gris</p>
        <h1 className="cuidado-title text-[2rem] leading-tight lg:text-[2.75rem]">
          {fn ? t.rich("helloNamed", { name: fn, accent: (c) => <span className="text-care-cobalt-ink">{c}</span> }) : t("hello")} <span aria-hidden="true">👋</span>
        </h1>
        <p className="text-[1.0625rem] text-care-muted">{t("tired")}</p>
        <p className="text-[1.0625rem] text-care-muted">
          {prof ? t.rich("giveJob", { job: prof, b: (c) => <strong className="font-medium text-care-rose-ink">{c}</strong> }) : t("give")} {t("receive")}
        </p>
        <p className="font-bold text-care-rose-ink">{t("first")}</p>
      </div>
      <Link href="/cuidado" className="cuidado-btn w-full lg:w-auto lg:px-10">
        {t("start")}
        <ArrowRight className="h-5 w-5" aria-hidden="true" />
      </Link>
    </MarcaFrame>
  )
}

/* sc-setup (890–1559). CU-10: «sumar a otra persona» distingue a quien compartís el cuidado (un
   familiar que se invita desde el círculo, sin el hospital), a otra persona que cuidás (su acceso lo
   habilita administración del hospital de su ficha) y a tu médico/a (no entra al círculo). */
// Textos en messages/*/careOnboarding.json (`add.step<Paso>Title` y `add.step<Paso>Body`).
const PASOS = ["Ask", "Open", "Show"] as const
export function Agregar() {
  const t = useTranslations("careOnboarding.add")
  const tShell = useTranslations("careShell.frame")
  const { people } = usePeople()
  const preview = [{ key: "yo", label: tShell("me"), p: null }, ...people.familiares.map((p) => ({ key: p.circleId, label: firstName(p.name), p }))]
  // Se puede invitar a compartir el cuidado de cualquier persona con círculo, incluida la propia ficha.
  const circulos = [...(people.yo ? [{ p: people.yo, label: t("ownCare") }] : []), ...people.familiares.map((p) => ({ p, label: p.homonym ? `${p.name} · ${lugarDe(p)}` : p.name }))]
  const titulo = (n: number, title: string, sub: string) => (
    <div className="flex gap-4">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-care-purple-soft font-medium text-care-purple-ink" aria-hidden="true">
        {n}
      </span>
      <div>
        <h2 className="text-[1.125rem]">{title}</h2>
        <p className="text-[0.9375rem] text-care-muted">{sub}</p>
      </div>
    </div>
  )
  return (
    // L9 (mockup 24): dentro del marco; en escritorio, «Otra persona» a la derecha, más ancha, y las otras dos a la izquierda.
    <ScreenBody wide>
      <PageHead title={t("title")} sub={t("sub")} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)] lg:grid-rows-[auto_1fr] lg:items-start">
        <section aria-labelledby="sumar-familiar" className="cuidado-card space-y-4 p-5 lg:col-start-1 lg:row-start-1">
          <div id="sumar-familiar">{titulo(1, t("familyTitle"), t("familySub"))}</div>
          {circulos.length ? (
            <ul className="space-y-2">
              {circulos.map(({ p, label }) => (
                <li key={p.circleId}>
                  <Link href={`/cuidado/${p.circleId}/integrantes?invitar=1`} className="cuidado-btn-outline w-full justify-between text-left">
                    <span className="min-w-0">{t.rich("inviteToShare", { name: label, b: (c) => <span className="font-medium [overflow-wrap:anywhere]">{c}</span> })}</span>
                    <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl bg-care-bg2 p-4 text-[0.9375rem] text-care-muted">{t("addFirst")}</p>
          )}
        </section>
        <section aria-labelledby="sumar-otra" className="cuidado-card space-y-5 p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:p-6">
          <div id="sumar-otra">{titulo(2, t("otherTitle"), t("otherSub"))}</div>
          <p className="rounded-2xl bg-care-bg2 p-4 text-[0.9375rem] text-care-muted">{t("otherNote")}</p>
          <NuevaPersona />
          <details className="rounded-2xl border border-care-line p-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("hospitalQuestion")}</summary>
            <p className="mt-2 text-[0.9375rem] text-care-muted">{t("hospitalAnswer")}</p>
            <ol className="mt-3 space-y-4 border-l-2 border-care-line pl-4">
              {PASOS.map((paso) => (
                <li key={paso}>
                  <h3 className="font-medium">{t(`step${paso}Title`)}</h3>
                  <p className="text-[0.9375rem] text-care-muted">{t(`step${paso}Body`)}</p>
                </li>
              ))}
            </ol>
          </details>
          <div className="space-y-2">
            <p className="text-[0.9375rem] text-care-muted">{t("preview")}</p>
            <ul className="flex flex-wrap items-center gap-2">
              {preview.map(({ key, label, p }) => {
                const tono = personTone(p)
                return (
                  <li key={key} className="cuidado-chip cursor-default" style={{ background: tono.bg, color: tono.ink }}>
                    {label}
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
        <section aria-labelledby="sumar-medico" className="cuidado-card space-y-3 p-5 lg:col-start-1 lg:row-start-2 lg:self-start">
          <div id="sumar-medico">{titulo(3, t("doctorTitle"), t("doctorSub"))}</div>
          <p className="text-[0.9375rem] text-care-muted">{t("doctorNote")}</p>
        </section>
      </div>
    </ScreenBody>
  )
}
