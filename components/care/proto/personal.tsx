/* eslint-disable @next/next/no-html-link-for-pages -- Full navigation clears in-memory state when crossing care contexts. */
"use client"
import { useEffect, useState, type ReactNode } from "react"
import { careSessionSchema } from "@/lib/care/contracts"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { css, famTheme } from "./css"
import { carePeople, type CarePerson } from "./people"
import { Bnav, FloatingPills, Screen, Topbar, useToast, useViendoToast } from "./shell"
import { usePersonalProfile } from "./profile"

type People = { yo: CarePerson | null; familiares: CarePerson[] }
// Pantallas personales sin datos de un paciente: solo nombres y vínculos para la barra.
export function usePeople() {
  const [people, setPeople] = useState<People>({ yo: null, familiares: [] })
  const [name, setName] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    fetch("/api/care/session", { cache: "no-store" })
      .then((r) => {
        if (r.status === 401) window.location.replace("/login?care=1")
        return r.json()
      })
      .then((d) => {
        const s = careSessionSchema.parse(d)
        setPeople(carePeople(s.patients))
        setName(s.profile?.name ?? null)
      })
      .catch(() => {})
      .finally(() => setReady(true))
  }, [])
  return { people, name, ready }
}
export function PersonalScreen({ id, active, topbar, people, children }: { id: string; active: "paravos" | "red" | null; topbar: ReactNode; people: People; children: ReactNode }) {
  useViendoToast()
  return (
    <Screen id={id} style={famTheme(null)}>
      <form hidden id="care-logout" action="/logout" method="post">
        <input type="hidden" name="care" value="1" />
      </form>
      <FloatingPills logoutForm="care-logout" />
      {topbar}
      {children}
      <Bnav active={active} yo={people.yo} familiares={people.familiares} current={null} hrefFor={(c) => (c === "yo" ? "/cuidado" : `/cuidado/${c}`)} />
    </Screen>
  )
}

/* Respiración 4-7-8 guiada (cuidador.html 2446 «Ejercicio para bajar la ansiedad ahora»). */
const steps = [
  ["Inhalá por la nariz", 4],
  ["Retené el aire", 7],
  ["Exhalá por la boca", 8],
] as const
function Breathing({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0)
  const [left, setLeft] = useState<number>(steps[0][1])
  const [round, setRound] = useState(1)
  useEffect(() => {
    const t = setInterval(() => {
      setLeft((l) => {
        if (l > 1) return l - 1
        setI((x) => {
          const n = (x + 1) % steps.length
          if (n === 0) setRound((r) => r + 1)
          setLeft(steps[n][1])
          return n
        })
        return l
      })
    }, 1000)
    return () => clearInterval(t)
  }, [])
  const done = round > 4
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="care-dialog" style={css("background:#fff;text-align:center;max-width:340px")}>
        <DialogTitle style={css("font-size:1.0625rem;font-weight:500")}>Respiración 4-7-8</DialogTitle>
        {done ? (
          <div style={css("font-size:0.9375rem;color:var(--muted);margin:16px 0")}>Listo. Cuatro ciclos completos. ¿Cómo te sentís?</div>
        ) : (
          <>
            <div aria-hidden="true" style={{ ...css("width:120px;height:120px;border-radius:50%;margin:18px auto;background:var(--grad);opacity:.85;transition:transform 1s ease"), transform: `scale(${i === 0 ? 0.6 + (0.4 * (4 - left + 1)) / 4 : i === 1 ? 1 : 0.6 + (0.4 * left) / 8})` }} />
            <div role="status" style={css("font-size:1.125rem;font-weight:500;margin-bottom:4px")}>
              {steps[i][0]} · {left}
            </div>
            <div style={css("font-size:0.8125rem;color:var(--muted)")}>ciclo {round} de 4</div>
          </>
        )}
        <button type="button" className="btn b-out" onClick={onClose} style={css("margin-top:16px;font-size:0.9375rem")}>
          Cerrar
        </button>
      </DialogContent>
    </Dialog>
  )
}

/* sc-paravos (2441–2463). */
export function ParaVos() {
  const { people } = usePeople()
  const profile = usePersonalProfile(true)
  const toast = useToast()
  const [breath, setBreath] = useState(false)
  const gustos = profile.data?.gustos ?? []
  const soon = () => toast("Muy pronto vas a poder leerlo acá")
  const event = () => toast("Es un ejemplo: todavía no gestionamos inscripciones")
  const key = (fn: () => void) => (e: { key: string }) => (e.key === "Enter" || e.key === " ") && fn()
  return (
    <PersonalScreen id="paravos" active="paravos" people={people} topbar={<Topbar title="Para vos hoy" titleId="pv-titulo" sub="basado en lo que te gusta" subId="pv-sub" />}>
      <main className="scroll" id="care-content">
        <div id="pv-gustos-wrap" style={css("margin-bottom:12px")}>
          {profile.data && gustos.length === 0 && (
            <div className="card c-dark" style={css("text-align:center;padding:20px")}>
              <div style={css("font-size:1.75rem;margin-bottom:8px")} aria-hidden="true">
                🌸
              </div>
              <div style={css("font-size:1rem;font-weight:500;margin-bottom:6px")}>Contanos qué te gusta</div>
              <div style={css("font-size:0.9375rem;color:var(--muted);margin-bottom:12px")}>Personalizamos este espacio según tus intereses para que sea de verdad para vos.</div>
              <a className="btn b-grad" href="/cuidado/perfil" style={css("font-size:0.9375rem;display:block;text-align:center;text-decoration:none")}>
                Elegir mis intereses
              </a>
            </div>
          )}
        </div>
        <div className="slabel gap">si tenés 2 minutos</div>
        <div className="cc" role="button" tabIndex={0} onClick={() => setBreath(true)} onKeyDown={key(() => setBreath(true))}>
          <div className="cc-top">
            <span className="pill-m">respiración</span>
            <span style={css("font-size:0.75rem;color:var(--muted)")}>2 min</span>
          </div>
          <div className="cc-title">Ejercicio para bajar la ansiedad ahora</div>
          <div className="cc-sub">Técnica 4-7-8 · guiada</div>
        </div>
        <div className="slabel gap">eventos esta semana</div>
        <div style={css("font-size:0.6875rem;color:var(--muted2);margin:-4px 0 8px")}>ejemplos de actividades · todavía no gestionamos inscripciones</div>
        <div className="cc c-blue" role="button" tabIndex={0} onClick={event} onKeyDown={key(event)}>
          <div className="cc-top">
            <span className="pill-ok">presencial · gratis</span>
            <span style={css("font-size:0.75rem;color:var(--muted)")}>jue 19hs</span>
          </div>
          <div className="cc-title">Grupo de cuidadores · Palermo</div>
          <div className="cc-sub">12 personas · facilitado por psicóloga</div>
        </div>
        <div className="cc" role="button" tabIndex={0} onClick={event} onKeyDown={key(event)}>
          <div className="cc-top">
            <span style={css("font-size:0.6875rem;font-weight:500;padding:2px 7px;border-radius:5px;background:var(--purple-l);color:var(--purple-t)")}>online · gratis</span>
            <span style={css("font-size:0.75rem;color:var(--muted)")}>sáb 10hs</span>
          </div>
          <div className="cc-title">Taller de escritura terapéutica</div>
          <div className="cc-sub">ACUAM · 1 hora · 8 cupos</div>
        </div>
        <div className="slabel gap">otras cuidadoras están leyendo</div>
        <div className="card">
          {[
            ["\"Decir no sin culpa\"", "3 min"],
            ["\"Cuidar sin desaparecer\"", "6 min"],
            ["\"Cuando el cuidador necesita cuidado\"", "5 min"],
          ].map(([t, m]) => (
            <div className="li" key={t} role="button" tabIndex={0} onClick={soon} onKeyDown={key(soon)}>
              <div className="li-body">
                <div className="li-title">{t}</div>
              </div>
              <span style={css("font-size:0.75rem;color:var(--muted)")}>{m}</span>
            </div>
          ))}
        </div>
        <div className="gap">
          <div className="slabel">tus intereses</div>
          <div id="pv-tags-wrap" style={css("margin-bottom:8px")}>
            {gustos.length ? (
              <div className="tagcloud">
                {gustos.map((g) => (
                  <span className="tchip" key={g}>
                    {g}
                  </span>
                ))}
              </div>
            ) : (
              <div style={css("font-size:0.9375rem;color:var(--muted)")}>
                Todavía no elegiste actividades.{" "}
                <a href="/cuidado/perfil" style={css("color:var(--purple-t)")}>
                  Elegirlas
                </a>
              </div>
            )}
          </div>
        </div>
      </main>
      {breath && <Breathing onClose={() => setBreath(false)} />}
    </PersonalScreen>
  )
}

function Like({ n }: { n: number }) {
  const [on, setOn] = useState(false)
  return (
    <button type="button" className="btn b-out" aria-pressed={on} onClick={() => setOn((v) => !v)} style={css("padding:6px 12px;font-size:0.8125rem;width:auto")}>
      {on ? "❤️" : "🤍"} {n + (on ? 1 : 0)}
    </button>
  )
}

/* sc-red (2537–2712): comunidad del prototipo con su contenido de ejemplo. */
const GROUP_TAGS: Record<string, string[]> = { alzheimer: ["adulto"], cronica: ["cronico", "adulto"], primera: ["adulto", "cronico", "discapacidad", "ninos"], distancia: ["adulto", "cronico", "discapacidad", "ninos"] }
export function Red() {
  const { people } = usePeople()
  const toast = useToast()
  const [q, setQ] = useState("")
  const [filtro, setFiltro] = useState("todos")
  const [post, setPost] = useState("")
  const visible = (g: string) => (filtro === "todos" || GROUP_TAGS[g]?.includes(filtro)) && (!q.trim() || (typeof document !== "undefined" && (document.getElementById(`grupo-${g}`)?.textContent ?? "").toLowerCase().includes(q.trim().toLowerCase())))
  const abrir = (g: string) => {
    const nombres: Record<string, string> = { alzheimer: "Cuidadoras de Alzheimer", cronica: "Enfermedades crónicas", primera: "Primera vez cuidando", distancia: "Cuidado a distancia" }
    toast(`«${nombres[g]}»: en la versión completa vas a acceder al chat grupal y a los encuentros`)
  }
  const publicar = () => toast(post.trim() ? "La red todavía no está abierta: tu texto no se publicó" : "Escribí algo para compartir")
  const responder = () => toast("La red todavía no está abierta")
  return (
    <PersonalScreen id="red" active="red" people={people} topbar={<Topbar title="Red de cuidadoras" sub="no estás sola en esto" />}>
      <main className="scroll" id="care-content">
        <div style={css("font-size:0.6875rem;color:var(--muted2);margin-bottom:8px")}>contenido de ejemplo · la red todavía no está abierta</div>
    <input className="inp" aria-label="Buscar en la red" placeholder="🔍  buscar por situación, zona, edad..." value={q} onChange={(e) => setQ(e.target.value)} style={css("margin-bottom:14px")} />
    <div className="opts" style={css("margin-bottom:14px")} id="filtros-red">
      <button type="button" className={`opt${filtro === "todos" ? " sel" : ""}`} aria-pressed={filtro === "todos"} onClick={() => setFiltro("todos")}>todas</button>
      <button type="button" className={`opt${filtro === "adulto" ? " sel" : ""}`} aria-pressed={filtro === "adulto"} onClick={() => setFiltro("adulto")}>adulto mayor</button>
      <button type="button" className={`opt${filtro === "cronico" ? " sel" : ""}`} aria-pressed={filtro === "cronico"} onClick={() => setFiltro("cronico")}>enfermedad crónica</button>
      <button type="button" className={`opt${filtro === "discapacidad" ? " sel" : ""}`} aria-pressed={filtro === "discapacidad"} onClick={() => setFiltro("discapacidad")}>discapacidad</button>
      <button type="button" className={`opt${filtro === "ninos" ? " sel" : ""}`} aria-pressed={filtro === "ninos"} onClick={() => setFiltro("ninos")}>niños</button>
    </div>
    <div className="slabel">grupos activos</div>
    <div id="grupos-lista">
      <div className="card c-rose" id="grupo-alzheimer" style={css("margin-bottom:10px;cursor:pointer")} role="button" tabIndex={0} hidden={!visible("alzheimer")} onClick={() => abrir("alzheimer")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && abrir("alzheimer")}>
        <div style={css("display:flex;align-items:center;gap:10px")}>
          <div className="nc nc-r" style={css("font-size:1.5rem")}>🧠</div>
          <div style={css("flex:1")}>
            <div style={css("font-size:1rem;font-weight:500;color:var(--text)")}>Cuidadoras de Alzheimer</div>
            <div style={css("font-size:0.75rem;color:var(--muted);margin-top:2px")}>234 personas · activo ahora</div>
          </div>
          <span className="pill-ok">activo</span>
        </div>
        <div style={css("font-size:0.8125rem;color:var(--muted);margin-top:10px;line-height:1.5")}>"Un espacio para las que cuidan a alguien que ya no recuerda, pero nosotras sí."</div>
        <div style={css("display:flex;gap:6px;margin-top:10px;flex-wrap:wrap")}>
          <span style={css("font-size:0.6875rem;background:var(--rose-l);color:var(--rose-t);padding:2px 7px;border-radius:4px")}>adulto mayor</span>
          <span style={css("font-size:0.6875rem;background:var(--rose-l);color:var(--rose-t);padding:2px 7px;border-radius:4px")}>demencia</span>
        </div>
      </div>
      <div className="card" id="grupo-cronica" style={css("margin-bottom:10px;cursor:pointer;border-color:rgba(100,120,220,.3);background:rgba(100,120,220,.06)")} role="button" tabIndex={0} hidden={!visible("cronica")} onClick={() => abrir("cronica")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && abrir("cronica")}>
        <div style={css("display:flex;align-items:center;gap:10px")}>
          <div className="nc nc-b" style={css("font-size:1.5rem")}>💊</div>
          <div style={css("flex:1")}>
            <div style={css("font-size:1rem;font-weight:500;color:var(--text)")}>Enfermedades crónicas</div>
            <div style={css("font-size:0.75rem;color:var(--muted);margin-top:2px")}>189 personas · 3 mensajes hoy</div>
          </div>
          <span className="pill-ok">activo</span>
        </div>
        <div style={css("font-size:0.8125rem;color:var(--muted);margin-top:10px;line-height:1.5")}>"Diabetes, EPOC, insuficiencia cardíaca — el cuidado que no termina."</div>
        <div style={css("display:flex;gap:6px;margin-top:10px;flex-wrap:wrap")}>
          <span style={css("font-size:0.6875rem;background:var(--blue-l);color:var(--blue-t);padding:2px 7px;border-radius:4px")}>crónico</span>
          <span style={css("font-size:0.6875rem;background:var(--blue-l);color:var(--blue-t);padding:2px 7px;border-radius:4px")}>largo plazo</span>
        </div>
      </div>
      <div className="card" id="grupo-primera" style={css("margin-bottom:10px;cursor:pointer;border-color:rgba(123,111,212,.3);background:rgba(123,111,212,.06)")} role="button" tabIndex={0} hidden={!visible("primera")} onClick={() => abrir("primera")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && abrir("primera")}>
        <div style={css("display:flex;align-items:center;gap:10px")}>
          <div className="nc nc-p" style={css("font-size:1.5rem")}>🌱</div>
          <div style={css("flex:1")}>
            <div style={css("font-size:1rem;font-weight:500;color:var(--text)")}>Primera vez cuidando</div>
            <div style={css("font-size:0.75rem;color:var(--muted);margin-top:2px")}>97 personas · muy activo</div>
          </div>
          <span className="pill-r">nuevo</span>
        </div>
        <div style={css("font-size:0.8125rem;color:var(--muted);margin-top:10px;line-height:1.5")}>"Para las que se encontraron cuidando sin haberlo elegido del todo."</div>
        <div style={css("display:flex;gap:6px;margin-top:10px;flex-wrap:wrap")}>
          <span style={css("font-size:0.6875rem;background:var(--purple-l);color:var(--purple-t);padding:2px 7px;border-radius:4px")}>principiantes</span>
          <span style={css("font-size:0.6875rem;background:var(--purple-l);color:var(--purple-t);padding:2px 7px;border-radius:4px")}>orientación</span>
        </div>
      </div>
      <div className="card" id="grupo-distancia" style={css("margin-bottom:10px;cursor:pointer;border-color:rgba(60,160,160,.3);background:rgba(60,160,160,.06)")} role="button" tabIndex={0} hidden={!visible("distancia")} onClick={() => abrir("distancia")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && abrir("distancia")}>
        <div style={css("display:flex;align-items:center;gap:10px")}>
          <div className="nc nc-t" style={css("font-size:1.5rem")}>📍</div>
          <div style={css("flex:1")}>
            <div style={css("font-size:1rem;font-weight:500;color:var(--text)")}>Cuidado a distancia</div>
            <div style={css("font-size:0.75rem;color:var(--muted);margin-top:2px")}>143 personas · activo</div>
          </div>
          <span className="pill-ok">activo</span>
        </div>
        <div style={css("font-size:0.8125rem;color:var(--muted);margin-top:10px;line-height:1.5")}>"Cuando el familiar está en otra ciudad o país y vos manejás todo desde lejos."</div>
        <div style={css("display:flex;gap:6px;margin-top:10px;flex-wrap:wrap")}>
          <span style={css("font-size:0.6875rem;background:var(--teal-l);color:var(--teal-t);padding:2px 7px;border-radius:4px")}>distancia</span>
          <span style={css("font-size:0.6875rem;background:var(--teal-l);color:var(--teal-t);padding:2px 7px;border-radius:4px")}>coordinación</span>
        </div>
      </div>
    </div>
    <div className="slabel">contá algo hoy</div>
    <div className="card c-dark">
      <textarea className="inp" id="nuevo-post" aria-label="Qué querés compartir" value={post} onChange={(e) => setPost(e.target.value)} placeholder="¿Qué querés compartir con la red? Una pregunta, un logro, un momento difícil..." style={css("min-height:80px;resize:none;margin-bottom:10px")} />
      <button type="button" className="btn b-grad" onClick={publicar}>publicar en la red</button>
    </div>
    <div className="slabel" style={css("margin-top:6px")}>encuentros presenciales · Buenos Aires</div>
    <div className="card c-dark" style={css("margin-bottom:10px")}>
      <div className="li" style={css("padding-top:0")}>
        <div className="li-ico" style={css("background:var(--rose-l);font-size:1.1875rem")}>📅</div>
        <div className="li-body">
          <div className="li-title">Círculo de cuidadoras — Palermo</div>
          <div className="li-sub">Miércoles 11 jun · 18:30hs · Centro Comunitario</div>
        </div>
        <span className="pill-w">5 lugares</span>
      </div>
      <div className="li">
        <div className="li-ico" style={css("background:var(--blue-l);font-size:1.1875rem")}>🧘</div>
        <div className="li-body">
          <div className="li-title">Taller: pausas para el cuidador</div>
          <div className="li-sub">Sábado 14 jun · 10:00hs · San Telmo</div>
        </div>
        <span className="pill-ok">gratis</span>
      </div>
      <div className="li" style={css("padding-bottom:0;border-bottom:none")}>
        <div className="li-ico" style={css("background:var(--purple-l);font-size:1.1875rem")}>💬</div>
        <div className="li-body">
          <div className="li-title">Grupo de escucha · online</div>
          <div className="li-sub">Jueves 12 jun · 20:00hs · Zoom</div>
        </div>
        <span className="pill-ok">libre</span>
      </div>
    </div>
    <div className="slabel">compartido hoy en la red</div>
    <div id="post-lista">
      <div className="card c-dark" style={css("margin-bottom:8px")}>
        <div style={css("display:flex;align-items:center;gap:8px;margin-bottom:8px")}>
          <div style={css("width:32px;height:32px;border-radius:50%;background:var(--rose-l);border:1.5px solid rgba(196,83,126,.4);display:flex;align-items:center;justify-content:center;font-size:1.0625rem")}>M</div>
          <div>
            <div style={css("font-size:0.8125rem;font-weight:500;color:rgba(20,15,35,.75)")}>Marcela · Buenos Aires</div>
            <div style={css("font-size:0.6875rem;color:var(--muted)")}>cuidadora de mamá · Alzheimer · hace 2hs</div>
          </div>
        </div>
        <div style={css("font-size:0.9375rem;color:var(--muted);line-height:1.6")}>"Hoy logré que comiera sola por primera vez en semanas. Pequeña victoria enorme para mí 🥹"</div>
        <div style={css("display:flex;gap:12px;margin-top:10px")}>
          <Like n={34} />
          <button type="button" className="btn b-out" style={css("padding:6px 12px;font-size:0.8125rem;width:auto")} onClick={responder}>💬 responder</button>
        </div>
      </div>
      <div className="card c-dark" style={css("margin-bottom:8px")}>
        <div style={css("display:flex;align-items:center;gap:8px;margin-bottom:8px")}>
          <div style={css("width:32px;height:32px;border-radius:50%;background:var(--blue-l);border:1.5px solid rgba(100,120,220,.4);display:flex;align-items:center;justify-content:center;font-size:1.0625rem")}>S</div>
          <div>
            <div style={css("font-size:0.8125rem;font-weight:500;color:rgba(20,15,35,.75)")}>Silvina · Córdoba</div>
            <div style={css("font-size:0.6875rem;color:var(--muted)")}>cuidadora de marido · EPOC · hace 5hs</div>
          </div>
        </div>
        <div style={css("font-size:0.9375rem;color:var(--muted);line-height:1.6")}>"¿Alguien sabe cómo gestionar el certificado de discapacidad para traslados? No entiendo nada de ese trámite 😩"</div>
        <div style={css("display:flex;gap:12px;margin-top:10px")}>
          <Like n={12} />
          <button type="button" className="btn b-out" style={css("padding:6px 12px;font-size:0.8125rem;width:auto")} onClick={responder}>💬 responder</button>
        </div>
      </div>
      <div className="card c-dark" style={css("margin-bottom:14px")}>
        <div style={css("display:flex;align-items:center;gap:8px;margin-bottom:8px")}>
          <div style={css("width:32px;height:32px;border-radius:50%;background:var(--purple-l);border:1.5px solid rgba(123,111,212,.4);display:flex;align-items:center;justify-content:center;font-size:1.0625rem")}>A</div>
          <div>
            <div style={css("font-size:0.8125rem;font-weight:500;color:rgba(20,15,35,.75)")}>Ana · CABA</div>
            <div style={css("font-size:0.6875rem;color:var(--muted)")}>cuidadora de papá · ACV · hace 8hs</div>
          </div>
        </div>
        <div style={css("font-size:0.9375rem;color:var(--muted);line-height:1.6")}>"Recordatorio para todas: hoy es un buen día para tomar un café sola aunque sea 10 minutos ☕"</div>
        <div style={css("display:flex;gap:12px;margin-top:10px")}>
          <Like n={67} />
          <button type="button" className="btn b-out" style={css("padding:6px 12px;font-size:0.8125rem;width:auto")} onClick={responder}>💬 responder</button>
        </div>
    </div>
    </div>

      </main>
    </PersonalScreen>
  )
}
