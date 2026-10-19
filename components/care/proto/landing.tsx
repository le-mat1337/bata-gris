"use client"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { requestCareAccess } from "@/app/(auth)/login/cuidado/actions"
import { css } from "./css"

const MASCOTA = "/care/brand/mascota.png"
const TOKEN = /^[A-Za-z0-9_-]{43}$/
const KEY = "bg-codigo-invitacion"

function Mascota({ width, style }: { width: number; style: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- Imagen local fija del prototipo.
  return <img src={MASCOTA} alt="Logo Bata Gris" width={width} height={Math.round((width * 320) / 219)} style={css(`width:${width}px;height:auto;display:block;${style}`)} />
}

export function PublicFrame({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className="care-root">
      <div className="app-frame">
        <div className="app-shell">
          <div className="sc on" id={`sc-${id}`}>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}

/* Modales blancos de la landing (pedirAccesoAbrir 467, landingVerificarCodigo 514). */
function Overlay({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    box.current?.querySelector<HTMLElement>("input,button")?.focus()
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    document.addEventListener("keydown", key)
    return () => {
      document.removeEventListener("keydown", key)
      prev?.focus()
    }
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={label} style={css("position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px")} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} style={css("background:#fff;border-radius:16px;padding:24px;max-width:380px;width:100%;font-family:'DM Sans',sans-serif")}>
        {children}
      </div>
    </div>
  )
}
const BTN = "width:100%;background:linear-gradient(135deg,#534AB7,#9B7EE8);border:none;border-radius:10px;padding:13px;font-size:1rem;font-weight:500;color:#fff;cursor:pointer;font-family:inherit;margin-bottom:8px"
const BTN_OUT = "width:100%;background:none;border:1px solid rgba(20,15,35,.15);border-radius:10px;padding:11px;font-size:0.9375rem;color:rgba(20,15,35,.55);cursor:pointer;font-family:inherit"

export function DemoModal({ onClose }: { onClose: () => void }) {
  const [mail, setMail] = useState("")
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null)
  const [done, setDone] = useState(false)
  if (done)
    return (
      <Overlay onClose={onClose} label="Solicitud enviada">
        <div style={css("text-align:center")}>
          <div style={css("font-size:2rem;margin-bottom:8px")} aria-hidden="true">
            ✓
          </div>
          <div style={css("font-size:1.0625rem;font-weight:600;margin-bottom:8px;color:#141023")}>¡Listo!</div>
          <div style={css("font-size:0.875rem;color:rgba(20,15,35,.6);margin-bottom:18px")}>Guardamos tu mail. Te vamos a escribir apenas tengamos un lugar disponible.</div>
          <button type="button" onClick={onClose} style={css(BTN.replace("margin-bottom:8px", ""))}>
            Cerrar
          </button>
        </div>
      </Overlay>
    )
  return (
    <Overlay onClose={onClose} label="Solicitar demo de Bata Gris">
      <div style={css("font-size:1.0625rem;font-weight:600;margin-bottom:6px;color:#141023")}>Solicitar demo de Bata Gris</div>
      <div style={css("font-size:0.8125rem;color:rgba(20,15,35,.55);margin-bottom:14px")}>Dejanos tu mail — te vamos a escribir con tu código de invitación en cuanto podamos.</div>
      <input className="inp" type="email" aria-label="Tu mail" placeholder="tu@mail.com" value={mail} onChange={(e) => setMail(e.target.value)} style={css("margin-bottom:10px")} />
      <div role="status" style={{ ...css("font-size:0.8125rem;margin-bottom:10px;min-height:18px"), color: msg?.error ? "#B23D68" : "var(--muted)" }}>
        {msg?.text}
      </div>
      <button
        type="button"
        style={css(BTN)}
        onClick={async () => {
          setMsg({ text: "Enviando…", error: false })
          const r = await requestCareAccess(mail)
          if (r.ok) setDone(true)
          else setMsg({ text: r.message, error: true })
        }}
      >
        Enviar
      </button>
      <button type="button" onClick={onClose} style={css(BTN_OUT)}>
        Cancelar
      </button>
    </Overlay>
  )
}

export function CodeModal({ onClose, then = "conoce" }: { onClose: () => void; then?: "conoce" | "invitacion" }) {
  const [code, setCode] = useState("")
  const [msg, setMsg] = useState("")
  const [demo, setDemo] = useState(false)
  if (demo) return <DemoModal onClose={onClose} />
  function enter() {
    const c = code.trim()
    if (!c) return setMsg("Ingresá tu código.")
    if (!TOKEN.test(c)) return setMsg("Ese código no es válido. Usá el código o el enlace de tu invitación.")
    try {
      sessionStorage.setItem(KEY, c)
    } catch {}
    window.location.assign(then === "conoce" ? "/login/cuidado/conoce" : `/invite/care/${c}`)
  }
  return (
    <Overlay onClose={onClose} label="Código de invitación">
      <div style={css("font-size:1.0625rem;font-weight:600;margin-bottom:6px;color:#141023")}>Código de invitación</div>
      <div style={css("font-size:0.8125rem;color:rgba(20,15,35,.55);margin-bottom:14px")}>Bata Gris está en etapa de prueba cerrada. Necesitás un código para entrar.</div>
      <input className="inp" type="password" aria-label="Tu código" placeholder="Tu código" autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && enter()} style={css("margin-bottom:10px")} />
      <div role="alert" style={css("font-size:0.8125rem;margin-bottom:10px;min-height:18px;color:#B23D68")}>
        {msg}
      </div>
      <button type="button" onClick={enter} style={css(BTN)}>
        Entrar
      </button>
      <button type="button" onClick={onClose} style={css(BTN_OUT)}>
        Cancelar
      </button>
      <div style={css("text-align:center;margin-top:12px")}>
        <button type="button" onClick={() => setDemo(true)} style={css("font-size:0.8125rem;color:rgba(20,15,35,.48);text-decoration:underline;cursor:pointer;background:none;border:none")}>
          ¿No tenés código? Solicitar demo
        </button>
      </div>
    </Overlay>
  )
}
const fromSession = () => {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}
const toInvite = (fallback: () => void) => {
  const c = fromSession()
  if (c && TOKEN.test(c)) window.location.assign(`/invite/care/${c}`)
  else fallback()
}

/* sc-landing (444–460). */
export function Landing() {
  const [modal, setModal] = useState<"code" | "demo" | null>(null)
  return (
    <PublicFrame id="landing">
      <main style={css("flex:1;overflow-y:auto")}>
        <div style={css("background:var(--bg);padding:32px 24px 48px;text-align:center;position:relative;overflow:hidden;min-height:100dvh;display:flex;flex-direction:column;justify-content:flex-start;align-items:center")}>
          <div style={css("position:absolute;inset:0;background:radial-gradient(ellipse at 70% 15%,rgba(120,60,200,.28) 0%,transparent 60%),radial-gradient(ellipse at 20% 85%,rgba(196,83,126,.18) 0%,transparent 55%);pointer-events:none")} />
          <Mascota width={238} style="margin:0 auto 2px;position:relative;filter:drop-shadow(0 4px 18px rgba(196,83,126,.35))" />
          <div style={css("font-size:1.5rem;font-weight:500;letter-spacing:.15em;text-transform:uppercase;color:rgba(20,15,35,.75);margin-bottom:12px;position:relative")}>bata gris</div>
          <h1 style={css("font-size:2.4375rem;font-weight:300;color:var(--text);line-height:1.2;margin-bottom:14px;position:relative")}>
            La app que cuida
            <br />
            <span style={css("font-weight:500;background:linear-gradient(90deg,#E87FB4,#9B7EE8);-webkit-background-clip:text;-webkit-text-fill-color:transparent")}>al que cuida</span>
          </h1>
          <p style={css("font-size:1rem;color:var(--muted);line-height:1.75;margin-bottom:10px;position:relative")}>Cuidar también merece cuidado.</p>
          {/* rgba(20,15,35,.35) queda < 3:1; mismo tono a ≥3:1. */}
          <p style={css("font-size:0.9375rem;color:rgba(20,15,35,.55);line-height:1.75;margin-bottom:36px;position:relative")}>En un mundo que exige tanto, nosotros te acompañamos en cada paso de tu día.</p>
          <button type="button" className="btn b-grad" onClick={() => setModal("code")} style={css("max-width:320px;font-size:1.125rem;padding:15px;position:relative;margin-bottom:10px")}>
            Conocé Bata Gris →
          </button>
          <a className="btn b-out" href="/login?care=1&modo=ingresar" style={css("max-width:320px;position:relative;display:block;text-decoration:none;text-align:center")}>
            Ya tengo cuenta · ingresar
          </a>
          <button type="button" onClick={() => setModal("demo")} style={css("font-size:0.8125rem;color:rgba(20,15,35,.5);margin-top:16px;position:relative;cursor:pointer;text-decoration:underline;background:none;border:none")}>
            ¿No tenés código? Solicitar demo
          </button>
          <p style={css("font-size:0.75rem;color:rgba(20,15,35,.48);margin-top:12px;position:relative")}>Sin tarjeta · cancelás cuando querés</p>
        </div>
      </main>
      {modal === "code" && <CodeModal onClose={() => setModal(null)} />}
      {modal === "demo" && <DemoModal onClose={() => setModal(null)} />}
    </PublicFrame>
  )
}

const BENEFITS: [string, string, string, string][] = [
  ["card c-rose", "📋", "Checklist unificado del familiar", "Indicaciones médicas, estudios, trámites y síntomas a vigilar — todo en un solo lugar, con adherencia calculada."],
  ["card c-blue", "🩺", "Resumen automático al médico", "Mandá el historial semanal o mensual por WhatsApp, o descargalo como PDF. Sin tener que recordar nada."],
  ["card c-dark|rgba(155,126,232,.3)", "💚", "Tu bienestar, también", "Check-in diario de cómo estás vos. Alertas tempranas de burnout. Porque sin vos bien, nada funciona."],
  ["card c-dark|rgba(100,120,220,.3)", "🔔", "Recordatorios de trámites y estudios", "La app te avisa cuando se acerca el vencimiento de un trámite o un estudio pendiente. Por WhatsApp o mail."],
  ["card c-dark|rgba(60,160,100,.3)", "☁️", "Todo en la nube, en cualquier celular", "Tus datos guardados y sincronizados. Si cambiás de celular o abrís desde otra pantalla, todo sigue ahí."],
]
/* sc-landing2 (643–696). */
export function Landing2() {
  const [modal, setModal] = useState(false)
  return (
    <PublicFrame id="landing2">
      <main style={css("flex:1;overflow-y:auto;padding:32px 20px 48px")}>
        <div style={css("text-align:center;margin-bottom:28px")}>
          <Mascota width={150} style="margin:0 auto 14px;position:relative;filter:drop-shadow(0 4px 16px rgba(196,83,126,.3))" />
          <h1 style={css("font-size:2rem;font-weight:500;color:var(--text);margin-bottom:8px")}>Entendemos.</h1>
          <div style={css("font-size:1rem;color:var(--muted);line-height:1.75")}>Sabemos lo que es llegar a casa después de un día entero cuidando a otro, y no tener energía ni para preguntarte cómo estás vos.</div>
        </div>
        <div style={css("font-size:0.6875rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted2);margin-bottom:14px;text-align:center")}>lo que bata gris hace por vos</div>
        {BENEFITS.map(([cls, ico, t, d], i) => {
          const [c, border] = cls.split("|")
          return (
            <div className={c} key={t} style={{ ...css(`margin-bottom:${i === BENEFITS.length - 1 ? "24px" : "10px"}`), ...(border ? { borderColor: border } : {}) }}>
              <div style={css("display:flex;align-items:center;gap:12px")}>
                <div style={css("font-size:1.625rem")} aria-hidden="true">
                  {ico}
                </div>
                <div>
                  <div style={css("font-size:1rem;font-weight:500;color:var(--text);margin-bottom:3px")}>{t}</div>
                  <div style={css("font-size:0.8125rem;color:var(--muted);line-height:1.5")}>{d}</div>
                </div>
              </div>
            </div>
          )
        })}
        <div style={css("background:#F5F3FA;border-left:2px solid var(--rose);border-radius:0 var(--rs) var(--rs) 0;padding:14px 16px;margin-bottom:28px")}>
          <div style={css("font-size:1rem;color:rgba(20,15,35,.7);line-height:1.7;font-style:italic;margin-bottom:6px")}>
            &quot;Sabemos que hay algo que necesitás.
            <br />
            Yo estuve en tu lugar y sé que a veces es caótico todo.&quot;
          </div>
          <div style={css("font-size:0.75rem;color:rgba(20,15,35,.48)")}>BAC Credomatic · 2026</div>
        </div>
        <button type="button" className="btn b-grad" onClick={() => toInvite(() => setModal(true))} style={css("font-size:1.125rem;padding:16px;margin-bottom:10px")}>
          ✨ Iniciar prueba gratis · 1 semana
        </button>
        <a className="btn b-out" href="/login/cuidado" style={css("font-size:1rem;padding:10px;display:block;text-align:center;text-decoration:none")}>
          ← Volver
        </a>
      </main>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

/* sc-planes (699–748). Los planes se muestran; el acceso sigue siendo por invitación. */
export function Planes() {
  const [modal, setModal] = useState(false)
  const elegir = () => toInvite(() => setModal(true))
  return (
    <PublicFrame id="planes">
      <main style={css("flex:1;overflow-y:auto;padding:24px 20px 48px")}>
        <div style={css("font-size:0.6875rem;letter-spacing:.15em;text-transform:uppercase;color:var(--muted2);margin-bottom:8px")}>bata gris</div>
        <Mascota width={130} style="margin:0 auto 10px;position:relative;filter:drop-shadow(0 4px 16px rgba(196,83,126,.3))" />
        <h1 style={css("font-size:1.75rem;font-weight:500;margin-bottom:4px")}>Elegí tu plan</h1>
        <div style={css("font-size:0.9375rem;color:var(--muted);margin-bottom:20px")}>Cambiás cuando quieras. Sin compromisos largos.</div>
        <div className="plan" style={css("border-radius:12px;padding:18px;margin-bottom:12px;border:1.5px solid rgba(20,15,35,.12)")}>
          <div className="plan-n" style={css("color:var(--text)")}>
            Free
          </div>
          <div className="plan-p">$0</div>
          <div className="plan-per">por mes</div>
          <div style={css("font-size:0.8125rem;color:var(--muted);margin:6px 0 12px;line-height:1.5")}>Para arrancar y organizar lo básico de una persona que cuidás.</div>
          {["1 familiar", "Turnos médicos y gastos", "1 resumen al mes para el médico"].map((f) => (
            <div className="pfeat" key={f}>
              <span style={css("color:var(--text)")}>✓</span>
              {f}
            </div>
          ))}
          <div className="pfeat" style={css("opacity:.5")}>
            <span>✕</span>Sin funciones de IA
          </div>
          <button type="button" className="btn b-out" style={css("margin-top:14px;font-size:0.9375rem;padding:12px")} onClick={elegir}>
            Elegir Free
          </button>
        </div>
        <div className="plan" style={css("background:rgba(83,74,183,.08);border:1.5px solid rgba(83,74,183,.35);border-radius:12px;padding:18px;margin-bottom:12px")}>
          {/* #a89be8 del HTML queda < 3:1 sobre lavanda; mismo tono a ≥3:1. */}
          <div className="plan-n" style={css("color:#6B5BC4")}>
            Plan $12
          </div>
          <div className="plan-p" style={css("color:#6B5BC4")}>
            $12
          </div>
          <div className="plan-per">por mes</div>
          <div style={css("font-size:0.8125rem;color:var(--muted);margin:6px 0 12px;line-height:1.5")}>Para cuando cuidás a más de una persona y querés compartir con otro familiar.</div>
          {["Hasta 2 familiares", "Compartir con 1 familiar más", "Todo lo del plan Free"].map((f) => (
            <div className="pfeat" key={f}>
              <span style={css("color:#6B5BC4")}>✓</span>
              {f}
            </div>
          ))}
          <div className="pfeat" style={css("opacity:.5")}>
            <span>✕</span>Sin funciones de IA
          </div>
          <button type="button" className="btn" style={css("margin-top:14px;background:rgba(83,74,183,.25);border:1px solid rgba(83,74,183,.5);color:#534AB7;border-radius:var(--r);padding:12px;font-size:0.9375rem;font-family:inherit;cursor:pointer;width:100%")} onClick={elegir}>
            Elegir Plan $12
          </button>
        </div>
        <div className="plan plan-g" style={css("margin-bottom:12px")}>
          <div className="plan-badge">recomendado</div>
          <div className="plan-n" style={css("color:var(--rose-t)")}>
            Plan $20 · Completo
          </div>
          <div className="plan-p">$20</div>
          <div className="plan-per">por mes · interfamiliar + IA</div>
          <div style={css("font-size:0.8125rem;color:var(--muted);margin:6px 0 10px;line-height:1.5")}>Todo desbloqueado: familiares ilimitados y las funciones de inteligencia artificial.</div>
          {["Familiares ilimitados", "Compartir con más de un familiar", "Chat de carga con IA", "Agente de bienestar diario", "Lectura automática de comprobantes", "Resumen semanal con IA para el médico"].map((f) => (
            <div className="pfeat" key={f}>
              <span style={css("color:var(--rose-t)")}>✓</span>
              {f}
            </div>
          ))}
          <button type="button" className="btn b-grad" style={css("margin-top:14px;font-size:1.0625rem;padding:14px")} onClick={elegir}>
            ✨ Elegir Plan $20
          </button>
        </div>
        <div style={css("text-align:center;margin-top:8px")}>
          <button type="button" onClick={() => setModal(true)} style={css("background:none;border:none;color:var(--muted);font-size:0.875rem;text-decoration:underline;cursor:pointer;font-family:inherit;padding:8px")}>
            ¿Tenés un código de acceso?
          </button>
        </div>
      </main>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

/* sc-bloqueado (630–640). */
export function PruebaVencida() {
  const [modal, setModal] = useState(false)
  return (
    <PublicFrame id="bloqueado">
      <main style={css("flex:1;overflow-y:auto;padding:40px 24px;display:flex;flex-direction:column;justify-content:center;text-align:center")}>
        <div style={css("font-size:2.5rem;margin-bottom:12px")} aria-hidden="true">
          ⏳
        </div>
        <h1 style={css("font-size:1.5rem;font-weight:500;margin-bottom:10px")}>Tu semana de prueba gratis terminó</h1>
        <p style={css("font-size:1rem;color:var(--muted);margin-bottom:24px")}>Esperamos que Bata Gris te haya servido. Para seguir usándola, con todo tu historial guardado tal cual lo dejaste, activá tu plan.</p>
        <button type="button" className="btn b-grad" onClick={() => setModal(true)} style={css("font-size:1.0625rem;padding:14px;margin-bottom:10px")}>
          Quiero activar mi plan →
        </button>
        <div style={css("text-align:center;margin-top:20px")}>
          <a href="/login?care=1&modo=ingresar" style={css("font-size:0.8125rem;color:var(--muted);cursor:pointer;text-decoration:underline")}>
            🚪 cerrar sesión
          </a>
        </div>
      </main>
      {modal && <DemoModal onClose={() => setModal(false)} />}
    </PublicFrame>
  )
}

/* «¿Todavía no tenés cuenta? Creála» del ingreso: abre el código de invitación. */
export function CreateAccountToggle() {
  const [modal, setModal] = useState(false)
  return (
    <>
      <p className="care-toggle">
        ¿Todavía no tenés cuenta?
        <button type="button" onClick={() => setModal(true)} style={css("font-size:0.875rem;color:var(--purple-t);cursor:pointer;text-decoration:underline;margin-left:4px;background:none;border:none;padding:0;font-family:inherit")}>
          Creála
        </button>
      </p>
      {modal && <CodeModal then="invitacion" onClose={() => setModal(false)} />}
    </>
  )
}
