"use client"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { Bell, Briefcase, Check, Heart, LifeBuoy, Mail, MessageCircle, Mic, Moon, PenLine, Pencil, Phone, Stethoscope, UserRound } from "lucide-react"
import type { PersonalProfile } from "@/lib/care/quick-items"
import { ENFERMEDADES_PROPIAS, elegirEnfermedad } from "@/lib/care/catalogos"
import { coincideLugar, lugarTexto, porCercania, recursosDe, redEjemplo } from "@/lib/care/location"
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { useToast } from "../proto/shell"
import type { PersonalProfileState } from "../proto/profile"
import { Card, CardTitle, Choices, DateParts, Especialidad, ModeToggle, Note, btnSm } from "./ui"

// Bienestar (mockup 20): «Hoy» y «Mi perfil de bienestar» con el contenido de ejemplo del prototipo. Los
// textos, opciones y lo que se guarda en el perfil personal se conservan; cambia la forma.

const sm = btnSm
const slug = (t: string) => "bi-" + t.normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40)
const chips = (legend: string, options: readonly (readonly [string, string])[], value: string | null | undefined, onPick: (v: string) => void, hint?: string) => (
  <Choices legend={legend} name={slug(legend)} options={options} value={value ?? null} allowNone={false} hint={hint} onChange={(v) => v && onPick(v)} />
)

function Honest({ open, title, text, onClose }: { open: boolean; title: string; text: string; onClose: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent className="cuidado-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle className="cuidado-title text-[1.375rem]">{title}</AlertDialogTitle>
          <AlertDialogDescription className="whitespace-pre-line text-[1rem] text-care-ink">{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction className="cuidado-btn">Entendido</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** «¿Tenés a alguien con quién hablar?»: texto fijo, sin promesa de atención humana (riesgo R2). */
export function SosCard({ pais }: { pais?: string | null }) {
  const [sos, setSos] = useState<"" | "now" | "turno">("")
  // CU-10: el número de emergencias y las líneas verificadas salen del país del perfil.
  const r = recursosDe(pais)
  const ahora = [
    // Sin país cargado se conserva la referencia de Argentina, el país base del producto (CU-00).
    r.emergencia ? `Si estás en peligro o sentís que podés hacerte daño, llamá ya al ${r.emergencia.numero} (${r.emergencia.nombre.toLowerCase()} en ${r.pais}).` : `Si estás en peligro o sentís que podés hacerte daño, llamá ya al servicio de emergencias de tu zona${pais ? "" : " (en Argentina, 911)"}.`,
    ...r.lineas.map((l) => `${l.nombre}: ${l.numero}. ${l.detalle}`),
    "Si podés, escribile o llamá ahora a alguien de confianza y contale cómo estás.",
    "Bata Gris todavía no tiene atención humana en vivo.",
  ].join("\n\n")
  return (
    <section aria-labelledby="sos" className="rounded-3xl bg-[#2a2148] p-5 text-[#f5f4fb]">
      <h2 id="sos" className="flex items-center gap-2 text-[1.0625rem] font-medium">
        <LifeBuoy className="h-5 w-5" aria-hidden="true" />
        ¿Tenés a alguien con quién hablar?
      </h2>
      <p className="mt-1 text-[0.9375rem] text-[#dcd6f5]">Si lo necesitás en algún momento, acá tenés por dónde empezar.</p>
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" className="cuidado-btn w-full" onClick={() => setSos("now")}>
          Necesito hablar con alguien ahora
        </button>
        <button type="button" className="min-h-12 w-full rounded-[14px] border border-[#f5f4fb66] px-4 text-[#f5f4fb] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#f5f4fb]" onClick={() => setSos("turno")}>
          Que me ayuden a conseguir un turno con un profesional
        </button>
      </div>
      <Honest open={sos === "now"} title="Hablar con alguien ahora" text={ahora} onClose={() => setSos("")} />
      <Honest open={sos === "turno"} title="Un turno con un profesional" text={"Por ahora Bata Gris no gestiona turnos. Podés pedirlo a tu médico/a de cabecera o a tu obra social; abajo podés guardar sus datos para tenerlos a mano."} onClose={() => setSos("")} />
    </section>
  )
}

/** Interruptor Voz / Manual del check-in (contenido de ejemplo): la voz no sale del teléfono (CU-09). */
export function CheckinVoice() {
  const [voz, setVoz] = useState(true)
  const [hint, setHint] = useState(false)
  const option = (on: boolean) => `flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[0.9375rem] ${on ? "bg-care-surface font-medium text-care-ink shadow-sm ring-1 ring-care-line-strong" : "text-care-muted"}`
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Cómo responder" className="flex gap-1 rounded-2xl border border-care-line bg-care-bg2 p-1">
        <button type="button" aria-pressed={voz} className={option(voz)} onClick={() => setVoz(true)}>
          <Mic className="h-4 w-4" aria-hidden="true" />
          Voz
        </button>
        <button type="button" aria-pressed={!voz} className={option(!voz)} onClick={() => setVoz(false)}>
          <PenLine className="h-4 w-4" aria-hidden="true" />
          Manual
        </button>
      </div>
      {voz && (
        <button type="button" className={`cuidado-btn-outline ${sm} w-full`} aria-expanded={hint} onClick={() => setHint(true)}>
          <Mic className="h-5 w-5" aria-hidden="true" />
          Contar cómo estuvo tu día
        </button>
      )}
      {voz && hint && <Note icon={Mic}>Para cuidar tu privacidad, tu voz no sale de tu teléfono: tocá las opciones o dictá con el micrófono del teclado.</Note>}
    </div>
  )
}

/** «Antes de empezar, contanos un poco de vos» (solo si falta completar). */
export function SobreVos({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const d = profile.data
  const [v, setV] = useState({ nacimiento: "", genero: "", cuidadoDividido: "" as "" | "si" | "no" })
  if (!d || (d.genero && d.cuidadoDividido)) return null
  return (
    <Card label="sobre-vos">
      <CardTitle id="sobre-vos" icon={UserRound}>
        Antes de empezar, contanos un poco de vos
      </CardTitle>
      <p className="mt-1 text-care-muted">Estos son tus datos, los de la persona que cuida.</p>
      <div className="mt-4 space-y-4">
        <DateParts id="sp-nacimiento" legend="Tu fecha de nacimiento" value={v.nacimiento || d.nacimiento || ""} onChange={(x) => setV((y) => ({ ...y, nacimiento: x }))} />
        {chips("Género", [["Femenino", "Femenino"], ["Masculino", "Masculino"], ["No binario", "No binario"], ["Prefiero no decir", "Prefiero no decir"]], v.genero || d.genero, (x) => setV((y) => ({ ...y, genero: x })))}
        {chips("¿Tu cuidado es dividido?", [["si", "Sí"], ["no", "No, cuido sola/o"]], v.cuidadoDividido || d.cuidadoDividido, (x) => setV((y) => ({ ...y, cuidadoDividido: x as "si" | "no" })))}
        <button
          type="button"
          className="cuidado-btn w-full sm:w-auto"
          onClick={() =>
            profile
              .save({ nacimiento: v.nacimiento || d.nacimiento || null, genero: v.genero || d.genero || null, cuidadoDividido: (v.cuidadoDividido || d.cuidadoDividido || null) as "si" | "no" | null })
              .then(() => toast("Datos guardados"))
              .catch((e) => toast((e as Error).message, "error"))
          }
        >
          Guardar y continuar
        </button>
      </div>
    </Card>
  )
}

/* «Tu salud también importa» (ms1–ms5, ms-res): preguntas que se abren de a una, como en el prototipo. */
type Salud = NonNullable<PersonalProfile["salud"]>
function Step({ title, icon: Icon, children }: { title: string; icon?: typeof Heart; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-2xl bg-care-bg2 p-4">
      <p className="flex items-center gap-2 text-[0.9375rem] font-medium text-care-muted">
        {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
        {title}
      </p>
      {children}
    </div>
  )
}
/** «Otra»: se escribe o se dicta con el micrófono del teclado (la voz no sale del teléfono, CU-09). Se guarda al salir del campo. */
function OtraEnfermedad({ saved, voz, onSave }: { saved: string; voz: boolean; onSave: (t: string) => void }) {
  const [v, setV] = useState(saved)
  return (
    <div>
      <label className="cuidado-label" htmlFor="salud-otra">
        {voz ? "Contalo con tus palabras: ¿qué enfermedad tenés?" : "¿Cuál otra?"}
      </label>
      <input id="salud-otra" className="cuidado-field" maxLength={200} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== saved && onSave(v.trim())} />
    </div>
  )
}
const PRIVACIDAD_SALUD = "Es un dato de salud: solo lo ves vos; no lo ven tu familia, los médicos ni ninguna empresa."
const hoyLocal = () => new Date().toLocaleDateString("en-CA")

/** C2: con alguna enfermedad crónica guardada con consentimiento, una invitación a cargar los propios controles. */
export function TusControles({ profile }: { profile: PersonalProfileState }) {
  const s: Salud = profile.data?.salud ?? {}
  const lista = [...(s.enfermedades ?? []).filter((e) => e !== "ninguna" && e !== "otra"), ...(s.enfermedadOtra ? [s.enfermedadOtra] : [])]
  if (!profile.data?.saludConsentimiento || !lista.length) return null
  const texto = lista.length > 1 ? `${lista.slice(0, -1).join(", ")} y ${lista.at(-1)}` : lista[0]
  return (
    <Card label="controles" className="space-y-3">
      <CardTitle id="controles" icon={Stethoscope}>
        Tus controles
      </CardTitle>
      <p>Con {texto}, conviene hacer controles periódicos con tu médico. Cargá tu próximo turno: te aparece en «Tu día de hoy».</p>
      <Link href="/cuidado/turnos?nuevo=1" className={`cuidado-btn-outline ${btnSm}`}>
        Cargar un turno tuyo
      </Link>
    </Card>
  )
}

export function SaludPropia({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const s: Salud = profile.data?.salud ?? {}
  const [voz, setVoz] = useState(false)
  const set = (patch: Partial<Salud>) => profile.save({ salud: { ...s, ...patch } }).catch((e) => toast((e as Error).message, "error"))
  const guardar = (patch: Partial<PersonalProfile>) => profile.save(patch).catch((e) => toast((e as Error).message, "error"))
  const consentida = Boolean(profile.data?.saludConsentimiento)
  // Enfermedades guardadas antes de pedir consentimiento (CU-11): se conservan solo si la persona acepta.
  const previas = !consentida && Boolean(s.enfermedades?.some((e) => e !== "ninguna") || s.enfermedadOtra)
  const [sinResponder, setSinResponder] = useState(false)
  const show2 = Boolean(s.sueno && (!["menos de 4h", "4-5h"].includes(s.sueno) || s.lectura))
  const show3 = show2 && Boolean(s.consulta)
  const show4 = show3 && Boolean(s.presion)
  const show5 = show4 && Boolean(s.hobbyFrecuencia)
  const done = show5 && Boolean(s.actividades)
  // CU-10: actividades de ejemplo de la ciudad del perfil (o del país); sin lugar, las primeras del ejemplo.
  const donde = { pais: profile.data?.pais ?? "", ciudad: profile.data?.ciudad ?? "" }
  const cerca = porCercania(redEjemplo.encuentros.filter((e) => !lugarTexto(donde) || coincideLugar(e, donde)), donde).slice(0, 3)
  const toggle = (list: string[] | undefined, v: string) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v])
  const multi = (legend: string, options: string[], list: string[] | undefined, onPick: (v: string) => void) => (
    <fieldset>
      <legend className="cuidado-label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = (list ?? []).includes(o)
          return (
            <button key={o} type="button" aria-pressed={on} className={`cuidado-chip border ${on ? "border-care-purple bg-care-purple-soft text-care-purple-ink" : "border-care-line-strong bg-care-surface"}`} onClick={() => onPick(o)}>
              {on && <Check className="h-4 w-4" aria-hidden="true" />}
              {o}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
  return (
    <Card label="salud" className="space-y-4">
      <CardTitle id="salud" icon={Stethoscope}>
        Tu salud también importa
      </CardTitle>
      <p className="text-care-muted">Sin vos bien, esto no anda. Respondé unas preguntas sobre vos: tardás 2 minutos.</p>
      <Step title="Empecemos">{chips("¿Cuántas horas dormís por noche?", [["menos de 4h", "Menos de 4 h"], ["4-5h", "4 a 5 h"], ["6-7h", "6 a 7 h"], ["8h+", "8 h o más"]], s.sueno, (v) => void set({ sueno: v }))}</Step>
      {s.sueno && ["menos de 4h", "4-5h"].includes(s.sueno) && (
        <div className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
          <p className="flex items-center gap-2 font-medium text-care-purple-ink">
            <Moon className="h-5 w-5" aria-hidden="true" />
            Una idea para vos
          </p>
          <p>Con tan poco sueño el cuerpo no se recupera. ¿Querés algo cortito para leer antes de dormir?</p>
          {chips("¿Querés algo para leer?", [["si", "Sí, quiero algo"], ["no", "Ahora no"]], s.lectura, (v) => void set({ lectura: v as "si" | "no" }))}
          {s.lectura === "si" && (
            <Link href="/cuidado/para-vos" className="cuidado-card cuidado-nav-item block p-4 hover:bg-care-bg2">
              <span className="block text-[0.9375rem] text-care-muted">Para esta noche</span>
              <span className="block font-medium">«Cómo apagar la cabeza antes de dormir»</span>
            </Link>
          )}
        </div>
      )}
      {show2 && (
        <Step title="Tu salud">
          {/* C2 (minuta del 29/10, ADR-038): las enfermedades crónicas son un dato de salud; se guardan solo con
              consentimiento explícito, que se puede retirar borrando lo guardado. */}
          {consentida ? (
            <>
              <ModeToggle onChange={setVoz} />
              {multi("¿Tenés alguna enfermedad crónica?", [...ENFERMEDADES_PROPIAS, "ninguna"], s.enfermedades, (e) => void set({ enfermedades: elegirEnfermedad(s.enfermedades, e) }))}
              {(voz || s.enfermedades?.includes("otra")) && <OtraEnfermedad key={s.enfermedadOtra ?? ""} saved={s.enfermedadOtra ?? ""} voz={voz} onSave={(t) => set({ enfermedadOtra: t, enfermedades: t && !s.enfermedades?.includes("otra") ? elegirEnfermedad(s.enfermedades, "otra") : s.enfermedades })} />}
              <button type="button" className={`cuidado-btn-ghost -ml-3 ${btnSm}`} onClick={() => void guardar({ salud: { ...s, enfermedades: [], enfermedadOtra: "" }, saludConsentimiento: null })}>
                Retirar mi consentimiento y borrar
              </button>
            </>
          ) : previas ? (
            <div role="group" aria-label="Consentimiento para tus datos de salud" className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
              <p className="font-medium">Ya habías guardado enfermedades crónicas.</p>
              <p className="text-[0.9375rem]">{PRIVACIDAD_SALUD} ¿Las conservamos?</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`cuidado-btn ${btnSm}`} onClick={() => void guardar({ saludConsentimiento: { fecha: hoyLocal() } })}>
                  Conservar
                </button>
                <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => void guardar({ salud: { ...s, enfermedades: [], enfermedadOtra: "" } })}>
                  Borrar
                </button>
              </div>
            </div>
          ) : !sinResponder ? (
            <div role="group" aria-label="Consentimiento para tus datos de salud" className="space-y-3 rounded-2xl bg-care-purple-soft p-4">
              <p className="font-medium">¿Tenés alguna enfermedad crónica?</p>
              <p className="text-[0.9375rem]">Es opcional y sirve para recordarte tus propios controles. {PRIVACIDAD_SALUD}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`cuidado-btn ${btnSm}`} onClick={() => void guardar({ saludConsentimiento: { fecha: hoyLocal() } })}>
                  Quiero responder
                </button>
                <button type="button" className={`cuidado-btn-outline ${btnSm}`} onClick={() => setSinResponder(true)}>
                  Prefiero no responder
                </button>
              </div>
            </div>
          ) : null}
          {chips("¿Cuándo fue tu última consulta médica?", [["este mes", "Este mes"], ["3 meses", "3 meses"], ["6 meses", "6 meses"], ["+1 año", "Más de 1 año"]], s.consulta, (v) => void set({ consulta: v }))}
        </Step>
      )}
      {show3 && <Step title="Un dato rápido">{chips("¿Cuándo te tomaste la presión por última vez?", [["esta semana", "Esta semana"], ["este mes", "Este mes"], ["no recuerdo", "No recuerdo"], ["sin tensiómetro", "No tengo tensiómetro"]], s.presion, (v) => void set({ presion: v }))}</Step>}
      {show4 && (
        <Step title="Tus momentos">
          {multi("¿Tenés un hobby?", ["🎨 manualidades", "📚 leer", "🌿 plantas", "🚶 caminar", "🎶 música", "🍳 cocinar", "ninguno"], s.hobbies, (h) => void set({ hobbies: toggle(s.hobbies, h) }))}
          {chips("¿Hace cuánto no lo hacés?", [["esta semana", "Esta semana"], ["hace semanas", "Hace semanas"], ["hace meses", "Hace meses"], ["ni lo recordaba", "Ni lo recordaba"]], s.hobbyFrecuencia, (v) => void set({ hobbyFrecuencia: v }))}
        </Step>
      )}
      {show5 && <Step title="Cerca tuyo">{chips("¿Queremos buscarte actividades cerca?", [["si", "Sí, buscame algo"], ["no", "Ahora no"]], s.actividades, (v) => void set({ actividades: v as "si" | "no" }), "Grupos, talleres, caminatas del barrio.")}</Step>}
      {done && s.actividades === "si" && (
        <div className="space-y-3">
          <h3 className="font-medium">Actividades cerca tuyo</h3>
          <p className="rounded-2xl bg-care-amber-soft px-4 py-3 text-[0.9375rem]">Ejemplos de actividades: confirmá día y lugar antes de ir.</p>
          <ul className="space-y-2" aria-label="Actividades de ejemplo">
            {cerca.map((e) => (
              <li key={e.id} className="rounded-2xl border border-care-line p-4">
                <p className="text-[0.9375rem] text-care-muted">
                  {e.cupo} · {e.cuando}
                </p>
                <p className="font-medium">{e.titulo}</p>
              </li>
            ))}
          </ul>
          {!lugarTexto(donde) && (
            <Link href="/cuidado/perfil" className="cuidado-btn-ghost -ml-3 text-[0.9375rem]">
              Completá tu país y ciudad para ver actividades cerca tuyo
            </Link>
          )}
        </div>
      )}
      {done && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 font-medium text-care-green-ink">
            <Check className="h-5 w-5" aria-hidden="true" />
            Perfil de salud propio guardado
          </p>
          <p>Gracias por contarnos. Vamos a recordarte cuidarte a vos también.</p>
          {["no recuerdo", "sin tensiómetro"].includes(s.presion ?? "") && <p className="rounded-2xl bg-care-rose-soft p-3 text-[0.9375rem]">Recordatorio: hace tiempo que no te tomás la presión. ¿Podés hacerlo esta semana?</p>}
          {["6 meses", "+1 año"].includes(s.consulta ?? "") && <p className="rounded-2xl bg-care-purple-soft p-3 text-[0.9375rem]">Tu turno también importa: hace mucho que no vas al médico. Guardá abajo los datos de tu médico de cabecera para pedir un turno.</p>}
        </div>
      )}
    </Card>
  )
}

export function MedicoCabecera({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const m = profile.data?.medicoCabecera ?? null
  const [edit, setEdit] = useState(false)
  const [later, setLater] = useState(false)
  const [v, setV] = useState({ nombre: "", especialidad: "", telefono: "", mail: "" })
  const tel = (m?.telefono ?? "").replace(/\D/g, "")
  if (later && !m) return null
  const input = (k: keyof typeof v, label: string, type = "text", max = 200) => (
    <div>
      <label className="cuidado-label" htmlFor={`mc-${k}`}>
        {label}
      </label>
      <input id={`mc-${k}`} className="cuidado-field" type={type} maxLength={max} value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
    </div>
  )
  return (
    <Card label="cabecera" className="space-y-3">
      <CardTitle id="cabecera" icon={Stethoscope}>
        Tu médico de cabecera
      </CardTitle>
      {m && !edit ? (
        <>
          <div>
            <p className="font-medium">{m.nombre || "—"}</p>
            <p className="text-[0.9375rem] text-care-muted">{m.especialidad || "Médico/a"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {tel && (
              <a href={`tel:${tel}`} className={`cuidado-btn-outline ${sm}`}>
                <Phone className="h-5 w-5" aria-hidden="true" />
                Llamar ahora · {m.telefono}
              </a>
            )}
            {tel && (
              <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" className={`cuidado-btn-outline ${sm}`}>
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
                WhatsApp
              </a>
            )}
            {m.mail && (
              <a href={`mailto:${m.mail}`} className={`cuidado-btn-outline ${sm}`}>
                <Mail className="h-5 w-5" aria-hidden="true" />
                Escribir por mail
              </a>
            )}
            <button
              type="button"
              className={`cuidado-btn-ghost ${sm}`}
              onClick={() => {
                setV({ nombre: m.nombre, especialidad: m.especialidad, telefono: m.telefono, mail: m.mail })
                setEdit(true)
              }}
            >
              <Pencil className="h-5 w-5" aria-hidden="true" />
              Editar
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-care-muted">Guardá sus datos. Un toque y podés llamar, escribir o WhatsApp.</p>
          {input("nombre", "Nombre del médico/a")}
          <Especialidad id="mc-especialidad" value={v.especialidad} onChange={(x) => setV((y) => ({ ...y, especialidad: x }))} />
          {input("telefono", "Teléfono", "tel", 60)}
          {input("mail", "Email (opcional)", "email", 320)}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              className="cuidado-btn sm:flex-1"
              onClick={() => {
                if (!v.nombre.trim() || !v.telefono.trim()) return toast("Completá nombre y teléfono.", "error")
                profile
                  .save({ medicoCabecera: v })
                  .then(() => {
                    setEdit(false)
                    toast("Médico de cabecera guardado")
                  })
                  .catch((e) => toast((e as Error).message, "error"))
              }}
            >
              Guardar
            </button>
            <button type="button" className="cuidado-btn-outline" onClick={() => (edit ? setEdit(false) : setLater(true))}>
              Después
            </button>
          </div>
        </>
      )}
    </Card>
  )
}

export function Ingresos({ profile }: { profile: PersonalProfileState }) {
  const toast = useToast()
  const [cap, setCap] = useState(false)
  const val = profile.data?.ingresos ?? null
  return (
    <Card label="ingresos" className="space-y-3">
      <CardTitle id="ingresos" icon={Briefcase}>
        ¿Tenés ingresos propios?
      </CardTitle>
      <p className="text-care-muted">Entendemos que el cuidado muchas veces afecta el trabajo. Queremos acompañarte mejor.</p>
      {chips("Tus ingresos", [["si", "Sí, trabajo"], ["parcial", "Parcialmente"], ["no", "No por ahora"]], val, (v) => {
        setCap(true)
        void profile.save({ ingresos: v as "si" | "parcial" | "no" }).catch((e) => toast((e as Error).message, "error"))
      })}
      {(cap || val) && (
        <div className="space-y-2 rounded-2xl bg-care-green-soft p-4">
          <p className="font-medium">¿Te gustaría que busquemos una capacitación sobre cuidado?</p>
          <p className="text-[0.9375rem]">Hay programas de formación para cuidadores que se pueden hacer a distancia.</p>
          <button type="button" className={`cuidado-btn-outline ${sm}`} onClick={() => toast("Te vamos a avisar cuando tengamos opciones de capacitación", "info")}>
            <Bell className="h-5 w-5" aria-hidden="true" />
            Me interesa saber más
          </button>
        </div>
      )}
    </Card>
  )
}

// «Cómo te afecta cuidar» (4 preguntas) se reemplazó por la escala de sobrecarga (CU-10,
// components/care/sections/sobrecarga.tsx). Las respuestas guardadas en `test` se conservan.
export function Recordatorios({ escala }: { escala?: { proxima: string; toca: boolean } | null }) {
  const dia = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "UTC" })
  return (
    <Card label="recs">
      <CardTitle id="recs" icon={Bell}>
        Tus recordatorios
      </CardTitle>
      {escala ? (
        <div className="mt-2 space-y-2">
          <p>{escala.toca ? "Te toca repetir la escala de sobrecarga." : `Escala de sobrecarga: te la recordamos el ${dia(escala.proxima)}.`}</p>
          {escala.toca && (
            <Link href="/cuidado/bienestar/sobrecarga" className={`cuidado-btn ${sm}`}>
              Hacerla ahora
            </Link>
          )}
          <p className="text-[0.9375rem] text-care-muted">Te lo mostramos acá, en la app; no enviamos avisos.</p>
        </div>
      ) : (
        <p className="mt-2 text-care-muted">Todavía no tenés recordatorios propios.</p>
      )}
    </Card>
  )
}
