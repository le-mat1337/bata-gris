import { getTranslations } from "next-intl/server"
import type { Cifra, Cita, Contenido } from "@/lib/web/contenido"
import { IconoWeb } from "./iconos"
import { Figura, LogoGrande, MascotaWeb } from "./imagenes"

// Secciones de la landing (fase B, ADR-036). Reciben el contenido del idioma del pedido (lib/web/contenido.ts).
export function HeroWeb({ c }: { c: Contenido }) {
  const { HERO, PUERTAS } = c
  return (
    <header id="inicio" className="web-hero">
      <div className="web-wrap">
        <LogoGrande className="web-hero-logo" alt={HERO.logoAlt} />
        <h1>{HERO.titulo}</h1>
        <p className="web-sub">{HERO.subtitulo}</p>
        <p className="web-tag">{HERO.frase}</p>
        <a href="#demo" className="web-btn">
          {HERO.boton}
        </a>
        <div className="web-puertas">
          {PUERTAS.map((p) => (
            <a key={p.href} href={p.href} className="web-puerta">
              <IconoWeb nombre={p.icono} />
              <b>{p.titulo}</b>
              <span>{p.texto} →</span>
            </a>
          ))}
        </div>
      </div>
    </header>
  )
}

type Nota = { tipo: "cita"; cita: Cita } | { tipo: "cifra"; cifra: Cifra }
/** Intercala citas y cifras en el orden en que están cargadas; las que sobran van al final. */
function intercalar(citas: readonly Cita[], cifras: readonly Cifra[]): Nota[] {
  const notas: Nota[] = []
  for (let i = 0; i < Math.max(citas.length, cifras.length); i++) {
    if (citas[i]) notas.push({ tipo: "cita", cita: citas[i] })
    if (cifras[i]) notas.push({ tipo: "cifra", cifra: cifras[i] })
  }
  return notas
}

export function VocesWeb({ c }: { c: Contenido }) {
  const { VOCES } = c
  return (
    <section className="web-sec web-alt" aria-labelledby="voces-titulo">
      <div className="web-wrap">
        <span className="web-cap">{VOCES.etiqueta}</span>
        <h2 id="voces-titulo">{VOCES.titulo}</h2>
        <p className="web-lead">{VOCES.bajada}</p>
        <ul className="web-muro">
          {intercalar(VOCES.citas, VOCES.cifras).map((n, i) =>
            n.tipo === "cita" ? (
              <li key={i} className="web-nota web-cita">
                <figure>
                  <blockquote>
                    <p>{n.cita.texto}</p>
                  </blockquote>
                  <figcaption>
                    <cite>{n.cita.quien}</cite>
                  </figcaption>
                </figure>
              </li>
            ) : (
              <li key={i} className="web-nota web-cifra">
                <b>{n.cifra.valor}</b>
                <p>{n.cifra.texto}</p>
              </li>
            ),
          )}
          <li className="web-nota web-cita web-extra">
            <p>
              <a href="#demo">{VOCES.extra}</a>
            </p>
          </li>
        </ul>
        <p className="web-fuente">{VOCES.fuente}</p>
      </div>
    </section>
  )
}

export function HistoriaWeb({ c }: { c: Contenido }) {
  const { HISTORIA } = c
  return (
    <section id="historia" className="web-sec web-historia" aria-labelledby="historia-titulo">
      <div className="web-wrap">
        <span className="web-cap">{HISTORIA.etiqueta}</span>
        <h2 id="historia-titulo">{HISTORIA.titulo}</h2>
        <blockquote>
          <p>{HISTORIA.texto}</p>
        </blockquote>
      </div>
    </section>
  )
}

export function DistintosWeb({ c }: { c: Contenido }) {
  const { DISTINTOS } = c
  return (
    <section className="web-sec web-distintos web-oscuro" aria-labelledby="distintos-titulo">
      <div className="web-wrap">
        <span className="web-cap">{DISTINTOS.etiqueta}</span>
        <h2 id="distintos-titulo">{DISTINTOS.titulo}</h2>
        <div className="web-linea" aria-hidden="true">
          <span className="web-punta">{DISTINTOS.puntas[0]}</span>
          <span className="web-trazo" />
          <span className="web-centro">
            <Figura size={84} />
          </span>
          <span className="web-trazo web-r" />
          <span className="web-punta">{DISTINTOS.puntas[1]}</span>
        </div>
        <p className="web-lead">{DISTINTOS.texto}</p>
      </div>
    </section>
  )
}

function Lista({ items }: { items: readonly string[] }) {
  return (
    <ul className="web-lista">
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  )
}
function Tarjeta({
  etiqueta,
  titulo,
  estado,
  filas,
  nota,
}: {
  etiqueta: string
  titulo: string
  estado?: string
  filas: readonly { texto: string; pill: string }[]
  nota?: string
}) {
  return (
    <div className="web-mock" role="img" aria-label={etiqueta}>
      <div className="web-fila">
        <span className="web-titulo-mock">{titulo}</span>
        {estado && <span className="web-pill">● {estado}</span>}
      </div>
      {filas.map((f) => (
        <div key={f.texto} className="web-fila">
          <span>{f.texto}</span>
          <span className="web-pill">{f.pill}</span>
        </div>
      ))}
      {nota && <small>{nota}</small>}
    </div>
  )
}

export async function PublicosWeb({ c }: { c: Contenido }) {
  const { profesionales: pro, familias: fam, empresas: emp, boton } = c.PUBLICOS
  const t = await getTranslations("web")
  return (
    <>
      <section id={pro.id} className="web-sec" aria-labelledby="profesionales-titulo">
        <div className="web-wrap web-publico">
          <div>
            <span className="web-cap">{pro.etiqueta}</span>
            <h2 id="profesionales-titulo">{pro.titulo}</h2>
            <p className="web-frase">{pro.frase}</p>
            <Lista items={pro.items} />
            <a href="#demo" className="web-btn">
              {boton}
            </a>
          </div>
          <div className="web-panel">
            <Tarjeta etiqueta={t("mockLabel", { title: pro.tarjeta.titulo })} {...pro.tarjeta} />
          </div>
        </div>
      </section>
      <section id={fam.id} className="web-sec web-alt" aria-labelledby="familias-titulo">
        <div className="web-wrap web-publico">
          <div>
            <span className="web-cap">{fam.etiqueta}</span>
            <h2 id="familias-titulo">{fam.titulo}</h2>
            <p className="web-frase">{fam.frase}</p>
            <Lista items={fam.items} />
            <a href="#demo" className="web-btn">
              {boton}
            </a>
          </div>
          <div className="web-panel">
            <MascotaWeb className="web-mascota" alt={fam.mascotaAlt} />
          </div>
        </div>
      </section>
      <section id={emp.id} className="web-sec" aria-labelledby="empresas-titulo">
        <div className="web-wrap web-publico">
          <div>
            <span className="web-cap">{emp.etiqueta}</span>
            <h2 id="empresas-titulo">{emp.titulo}</h2>
            <p className="web-lead">{emp.bajada}</p>
            <Lista items={emp.items} />
            <a href="#demo" className="web-btn">
              {boton}
            </a>
          </div>
          <div className="web-panel">
            <Tarjeta etiqueta={t("mockLabel", { title: emp.tarjeta.titulo })} {...emp.tarjeta} />
          </div>
        </div>
      </section>
    </>
  )
}

export function ConfianzaWeb({ c }: { c: Contenido }) {
  const { CONFIANZA } = c
  return (
    <section className="web-sec web-alt" aria-labelledby="confianza-titulo">
      <div className="web-wrap">
        <span className="web-cap">{CONFIANZA.etiqueta}</span>
        <h2 id="confianza-titulo">{CONFIANZA.titulo}</h2>
        <ul className="web-confianza">
          {CONFIANZA.tarjetas.map((t) => (
            <li key={t.titulo}>
              <IconoWeb nombre={t.icono} />
              <b>{t.titulo}</b>
              <span>{t.texto}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
