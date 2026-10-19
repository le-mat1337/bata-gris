/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { useEffect, useState } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { css } from "./css"
import { firstName } from "./people"
import { usePersonalProfile } from "./profile"
import { useToast } from "./shell"
import { usePeople } from "./personal"

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]
const PAISES = ["Argentina", "Bolivia", "Brasil", "Chile", "Colombia", "Costa Rica", "Cuba", "Ecuador", "El Salvador", "Guatemala", "Honduras", "México", "Nicaragua", "Panamá", "Paraguay", "Perú", "Puerto Rico", "República Dominicana", "Uruguay", "Venezuela", "España", "Estados Unidos", "Otro"]
const GUSTOS = ["📚 leer", "🌿 naturaleza", "🎶 música", "🍳 cocinar", "🧵 tejer", "🚶 caminar", "🎨 manualidades", "🧘 meditación", "📺 series", "🌸 jardín", "✍️ escribir", "🐕 mascotas"]
const MASCOTA = "/care/brand/mascota.png"

/* sc-registro (750–873): «Contanos sobre vos» en dos pasos, guardado en el perfil privado. */
export function Registro({ nuevo }: { nuevo: boolean }) {
  const { name } = usePeople()
  const profile = usePersonalProfile(true)
  const toast = useToast()
  const [step, setStep] = useState(1)
  const [v, setV] = useState({ d: "", m: "", a: "", genero: "", pais: "", profesion: "" })
  const [gustos, setGustos] = useState<string[]>([])
  const [otro, setOtro] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const p = profile.data
    if (!p) return
    const [a, m, d] = (p.nacimiento ?? "").split("-")
    // Precarga del formulario cuando llega el perfil guardado (una vez por lectura).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setV({ d: d ? String(Number(d)) : "", m: m ?? "", a: a ?? "", genero: p.genero ?? "", pais: p.pais ?? "", profesion: p.profesion ?? "" })
    setGustos(p.gustos ?? [])
    setOtro(p.otroGusto ?? "")
  }, [profile.data])
  const edad = (() => {
    if (!v.d || !v.m || !v.a) return null
    const nac = new Date(`${v.a}-${v.m}-${v.d.padStart(2, "0")}T12:00:00`)
    if (Number.isNaN(nac.getTime())) return null
    const hoy = new Date()
    let e = hoy.getFullYear() - nac.getFullYear()
    if (hoy.getMonth() < nac.getMonth() || (hoy.getMonth() === nac.getMonth() && hoy.getDate() < nac.getDate())) e--
    return e >= 0 && e <= 120 ? e : null
  })()
  const years = Array.from({ length: 2006 - 1920 + 1 }, (_, i) => String(2006 - i))
  async function finish() {
    setBusy(true)
    try {
      await profile.save({
        nacimiento: v.d && v.m && v.a ? `${v.a}-${v.m}-${v.d.padStart(2, "0")}` : (profile.data?.nacimiento ?? null),
        genero: v.genero || null,
        pais: v.pais || null,
        profesion: v.profesion.trim(),
        gustos,
        otroGusto: otro.trim(),
      })
      window.location.assign(nuevo ? "/cuidado/bienvenida" : "/cuidado")
    } catch (e) {
      toast((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="sc on" id="sc-registro">
      <main id="care-content" style={css("flex:1;overflow-y:auto;padding:30px 20px 48px")}>
        {!nuevo && (
          <div style={css("margin-bottom:10px")}>
            <a href="/cuidado" style={css("font-size:0.875rem;color:var(--muted);cursor:pointer;text-decoration:underline")}>
              ← volver
            </a>
          </div>
        )}
        <div style={css("text-align:center;margin-bottom:24px")}>
          <div className="t-logo" style={css("margin-bottom:8px")}>
            bata gris
          </div>
          <h1 style={css("font-size:1.75rem;font-weight:500;margin-bottom:8px")}>
            Contanos
            <br />
            sobre vos
          </h1>
          <p style={css("font-size:1rem;color:var(--muted)")}>Para acompañarte mejor desde el primer día.</p>
        </div>
        {step === 1 ? (
          <div id="rp1">
            <div style={css("background:rgba(123,111,212,.1);border:1px solid rgba(123,111,212,.3);border-radius:10px;padding:12px 14px;margin-bottom:16px;display:flex;align-items:center;gap:10px")}>
              <div style={css("font-size:1.625rem")} aria-hidden="true">
                🙋
              </div>
              <div>
                {/* #C4A8F0 del HTML queda a 1,9:1; mismo tono a ≥3:1. */}
                <div style={css("font-size:1rem;font-weight:500;color:#6353BE")}>Sobre mí</div>
                <div style={css("font-size:0.8125rem;color:rgba(99,83,190,.8)")}>Para acompañarte mejor a vos primero</div>
              </div>
            </div>
            <div className="slabel">lo básico</div>
            <div className="field">
              <label htmlFor="r-n">¿Cómo te llamás?</label>
              <input className="inp" id="r-n" value={name ?? ""} readOnly aria-describedby="r-n-help" />
              <div id="r-n-help" style={css("font-size:0.75rem;color:var(--muted);margin-top:4px")}>
                Es el nombre de tu invitación. Para cambiarlo, pedíselo a administración.
              </div>
            </div>
            <div className="field">
              <label id="r-fnac">Tu fecha de nacimiento</label>
              <div style={css("display:grid;grid-template-columns:80px 1fr 100px;gap:6px;margin-bottom:4px")} role="group" aria-labelledby="r-fnac">
                <select className="inp" aria-label="Día" value={v.d} onChange={(e) => setV((x) => ({ ...x, d: e.target.value }))} style={css("color:var(--muted)")}>
                  <option value="">día</option>
                  {Array.from({ length: 31 }, (_, i) => (
                    <option key={i}>{i + 1}</option>
                  ))}
                </select>
                <select className="inp" aria-label="Mes" value={v.m} onChange={(e) => setV((x) => ({ ...x, m: e.target.value }))} style={css("color:var(--muted)")}>
                  <option value="">mes</option>
                  {MESES.map((m, i) => (
                    <option key={m} value={String(i + 1).padStart(2, "0")}>
                      {m}
                    </option>
                  ))}
                </select>
                <select className="inp" aria-label="Año" value={v.a} onChange={(e) => setV((x) => ({ ...x, a: e.target.value }))} style={css("color:var(--muted)")}>
                  <option value="">año</option>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </div>
              <div style={css("font-size:0.8125rem;color:var(--muted);min-height:16px")}>{edad !== null && <span style={css("color:var(--green-t)")}>✓ {edad} años</span>}</div>
            </div>
            <div className="field" style={css("margin-bottom:10px")}>
              <label htmlFor="r-genero">Género</label>
              <select className="inp" id="r-genero" value={v.genero} onChange={(e) => setV((x) => ({ ...x, genero: e.target.value }))}>
                <option value="">Seleccionar...</option>
                {["Femenino", "Masculino", "No binario", "Prefiero no decir"].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
            <div className="field" style={css("margin-bottom:10px")}>
              <label htmlFor="r-p">País de residencia</label>
              <select className="inp" id="r-p" value={v.pais} onChange={(e) => setV((x) => ({ ...x, pais: e.target.value }))} style={css("color:var(--text)")}>
                <option value="">Seleccionar...</option>
                {PAISES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="r-pr">¿A qué te dedicás?</label>
              <input className="inp" id="r-pr" placeholder="ej: enfermera, docente, ama de casa" maxLength={120} value={v.profesion} onChange={(e) => setV((x) => ({ ...x, profesion: e.target.value }))} />
            </div>
            <button type="button" className="btn b-grad" onClick={() => setStep(2)} style={css("margin-top:4px")}>
              Continuar →
            </button>
          </div>
        ) : (
          <div id="rp2">
            <div className="slabel">lo que te gusta</div>
            <p style={css("font-size:1rem;color:var(--muted);margin-bottom:12px;line-height:1.5")}>Elegí lo que te represente — lo usamos para sugerirte contenido de verdad.</p>
            <div className="opts">
              {GUSTOS.map((g) => (
                <button type="button" key={g} className={`opt${gustos.includes(g) ? " sel" : ""}`} aria-pressed={gustos.includes(g)} onClick={() => setGustos((x) => (x.includes(g) ? x.filter((y) => y !== g) : [...x, g]))}>
                  {g}
                </button>
              ))}
            </div>
            <div className="field" style={css("margin-top:13px")}>
              <label htmlFor="r-otro">¿Algo más? (opcional)</label>
              <input className="inp" id="r-otro" placeholder="ej: fotografía, el mar, bailar..." maxLength={200} value={otro} onChange={(e) => setOtro(e.target.value)} />
            </div>
            <button type="button" className="btn b-grad" disabled={busy} onClick={() => void finish()} style={css("margin-top:4px")}>
              {nuevo ? "Empezar mi prueba gratis →" : "Guardar →"}
            </button>
            <button type="button" className="btn b-out" disabled={busy} onClick={() => window.location.assign(nuevo ? "/cuidado/bienvenida" : "/cuidado")}>
              Saltar por ahora
            </button>
          </div>
        )}
      </main>
    </div>
  )
}

/* sc-bienvenida (876–887). */
export function Bienvenida() {
  const { name } = usePeople()
  const profile = usePersonalProfile(true)
  const fn = name ? firstName(name) : ""
  const prof = profile.data?.profesion?.trim()
  return (
    <div className="sc on" id="sc-bienvenida">
      <main id="care-content" style={css("flex:1;background:#FBFAFD;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:52px 26px 36px;text-align:center;position:relative;overflow:hidden")}>
        <div style={css("position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,rgba(196,83,126,.22) 0%,transparent 65%),radial-gradient(ellipse at 80% 80%,rgba(100,120,220,.15) 0%,transparent 55%);pointer-events:none")} />
        {/* eslint-disable-next-line @next/next/no-img-element -- Imagen local fija del prototipo, sin optimización remota. */}
        <img src={MASCOTA} alt="Bata Gris" width={185} height={270} style={css("width:185px;height:auto;display:block;margin:0 auto 16px;position:relative;filter:drop-shadow(0 4px 16px rgba(196,83,126,.3))")} />
        <div className="t-logo" style={css("margin-bottom:12px;position:relative")}>
          bata gris
        </div>
        <h1 style={css("font-size:2.1875rem;font-weight:500;margin-bottom:16px;position:relative")}>
          Hola,{" "}
          <span id="bv-nom" style={css("background:linear-gradient(90deg,#E87FB4,#9B7EE8);-webkit-background-clip:text;-webkit-text-fill-color:transparent")}>
            {fn || "vos"}
          </span>{" "}
          👋
        </h1>
        <p style={css("font-size:1.0625rem;color:var(--muted);line-height:1.85;max-width:300px;position:relative")} id="bv-txt">
          Sabemos que estar al pendiente del otro también — vos también necesitás tus momentos.
          <br />
          <br />
          Sabés lo que es dar sin parar — sos {prof ? <strong style={css("color:var(--rose-t)")}>{prof}</strong> : "emprendedora"} y además cuidadora. Hoy te toca recibir un poco también.
          <br />
          <br />
          Por eso nos convertimos en tu aliado de bienestar.
          <br />
          <br />
          <strong style={css("color:var(--rose-t)")}>Acá sos vos primero.</strong>
        </p>
      </main>
      <div style={css("padding:22px 20px 30px;background:var(--bg)")}>
        <a className="btn b-grad" href="/cuidado" style={css("font-size:1.125rem;padding:14px;display:block;text-align:center;text-decoration:none")}>
          Empecemos juntas →
        </a>
      </div>
    </div>
  )
}

/* sc-setup (890–1559): el alta de un familiar la hace administración; se muestra el inicio del
   recorrido del HTML con ese aviso y se ofrece completar los datos propios. */
export function Agregar() {
  const [notice, setNotice] = useState(false)
  return (
    <div className="sc on" id="sc-setup">
      <main id="care-content" style={css("flex:1;overflow-y:auto;padding:24px 20px 48px")}>
        <div style={css("display:flex;justify-content:space-between;align-items:center;margin-bottom:16px")}>
          <a href="/cuidado" style={css("background:none;border:none;color:var(--muted);font-size:1rem;cursor:pointer;font-family:inherit;padding:0;text-decoration:none")}>
            ← volver
          </a>
          <div className="t-logo">bata gris</div>
          <div style={css("width:60px")} />
        </div>
        <p style={css("font-size:1rem;color:var(--muted);line-height:1.65")}>
          Entendemos que cuidar a otro es mucho.
          <br />
          Te ayudamos a <strong style={css("color:var(--text)")}>reunir todo, sin olvidarte de vos.</strong>
        </p>
        <div id="ia-intake-card" style={css("background:linear-gradient(135deg, rgba(212,83,126,.10), rgba(83,74,183,.10));border:1px solid rgba(212,83,126,.3);border-radius:14px;padding:16px 16px 18px;margin:16px 0 22px")}>
          <div style={css("display:flex;align-items:center;gap:8px;margin-bottom:4px")}>
            <span style={css("font-size:1.375rem")} aria-hidden="true">
              ✨
            </span>
            <span style={css("font-size:1.0625rem;font-weight:600;color:var(--text)")}>Sumar a otra persona</span>
          </div>
          <div style={css("font-size:0.8125rem;color:var(--muted);line-height:1.5;margin-bottom:12px")}>
            Para cuidar los datos de cada paciente, administración del hospital habilita a quién podés acompañar. Cuando lo haga, te llega una invitación por mail y la persona aparece en tus círculos.
          </div>
          <button type="button" className="btn b-grad" onClick={() => setNotice(true)} style={css("font-size:0.9375rem")}>
            ¿Cómo pido acceso?
          </button>
        </div>
        <div style={css("display:flex;align-items:center;gap:0;margin-bottom:24px")} aria-hidden="true">
          <div className="sdot done">1</div>
          <div className="sline done" />
          <div className="sdot on">2</div>
          <div className="sline" />
          <div className="sdot">3</div>
        </div>
        <div style={css("background:rgba(123,111,212,.1);border:1px solid rgba(123,111,212,.3);border-radius:10px;padding:12px 14px;margin-bottom:16px;display:flex;align-items:center;gap:10px")}>
          <div style={css("font-size:1.625rem")} aria-hidden="true">
            💜
          </div>
          <div>
            <div style={css("font-size:1rem;font-weight:500;color:#6353BE")}>¿A quién cuidás?</div>
            <div style={css("font-size:0.8125rem;color:rgba(99,83,190,.8)")}>Cada persona que cuidás aparece con su color en toda la app: la primera en violeta, la segunda en rosa, y así con cada una.</div>
          </div>
        </div>
        <div style={css("display:flex;gap:18px;justify-content:center;align-items:flex-end;margin-bottom:18px")}>
          <a href="/cuidado/perfil" style={css("display:flex;flex-direction:column;align-items:center;flex-shrink:0;cursor:pointer;text-decoration:none")}>
            <div style={css("width:66px;height:66px;border-radius:50%;background:#EFEBF7;border:3px solid rgba(20,15,35,.35);display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.1;padding:4px;box-sizing:border-box;font-size:0.75rem;font-weight:500;color:var(--text)")}>
              Yo · mis
              <br />
              datos
            </div>
          </a>
          <button type="button" onClick={() => setNotice(true)} style={css("display:flex;flex-direction:column;align-items:center;flex-shrink:0;cursor:pointer;background:none;border:none;padding:0")}>
            <div style={css("width:96px;height:96px;border-radius:50%;border:3px dashed rgba(123,111,212,.5);box-shadow:0 0 0 4px rgba(123,111,212,.08);display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.2;padding:4px;box-sizing:border-box;font-size:0.9375rem;font-weight:600;color:#6353BE")}>
              + agregar
              <br />
              familiar
            </div>
          </button>
        </div>
      </main>
      <AlertDialog open={notice} onOpenChange={setNotice}>
        <AlertDialogContent className="care-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Sumar a otra persona</AlertDialogTitle>
            <AlertDialogDescription>
              Pedile a administración del hospital de esa persona que te invite al cuidado. Necesitan su ficha y tu mail. Cuando acepten, vas a recibir un enlace para sumarte.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>Entendido</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
