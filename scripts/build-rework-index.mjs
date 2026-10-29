// Genera la galería del rework UX/UI (docs/ux/rework): index.html, relevamiento.html, manifest.json e INVENTARIO.md.
// Fuente: el bloque #meta de cada mockup y los results.json de las capturas "antes".
// Uso: node scripts/build-rework-index.mjs [--artifact=<dir>]  (con --artifact escribe además el índice como fragmento)
import fs from "node:fs"
import path from "node:path"

const ROOT = "docs/ux/rework"
const artifactDir = process.argv.find((a) => a.startsWith("--artifact="))?.slice(11)

const LOTES = [
  { id: "L0", titulo: "Fundamentos", nota: "Bloquea a todos los demás", mockups: [["00-fundamentos", "Fundamentos del sistema visual", "compartido", ["todas"]]] },
  { id: "L1", titulo: "Shell y acceso médico", mockups: [["01-shell-medico", "Navegación y encabezado", "medico", ["shell de (protected)", "menú Mi cuenta"]], ["02-acceso", "Acceso, invitación y recuperación", "medico", ["/login", "/invite/[token]", "/reset-password/[token]"]], ["03-perfil", "Perfil", "medico", ["/profile"]]] },
  { id: "L2", titulo: "Inicio y pacientes", mockups: [["04-inicio", "Inicio · Tu día", "medico", ["/"]], ["05-pacientes", "Directorio de pacientes", "medico", ["/patients"]], ["06-paciente-detalle", "Ficha del paciente", "medico", ["/patients/[id]", "/patients/[id]/care-summaries"]], ["07-ficha-paciente", "Formulario de paciente (alta y edición)", "medico", ["/patients/new", "alta breve", "datos en consulta", "edición en ficha"]]] },
  { id: "L3", titulo: "Consulta", mockups: [["08-consultas-lista", "Consultas y nueva consulta", "medico", ["/consultations", "/consultations/new"]], ["09a-consulta-registro", "Consulta · registro por voz", "medico", ["/consultations/[id]"]], ["09b-consulta-revision", "Consulta · revisión y finalización", "medico", ["/consultations/[id]"]], ["10-entregas-cuidado", "Entrega al paciente y su cuidado", "medico", ["/consultations/[id]/care-deliveries"]]] },
  { id: "L4", titulo: "Agenda, métricas y administración", mockups: [["11-agenda", "Agenda y secretaría", "medico", ["/schedule"]], ["12-metricas", "Métricas y registros", "medico", ["/metrics", "/metrics/records", "/metrics/population"]], ["13-administracion", "Administración", "medico", ["/admin", "/admin/hospitals", "/admin/cuidado"]]] },
  { id: "L6", titulo: "Cuidado: sistema y acceso", mockups: [["14-cuidado-sistema", "Sistema visual y navegación del cuidado", "cuidado", ["shell de /cuidado"]], ["15-cuidado-acceso", "Presentación, acceso y bienvenida", "cuidado", ["/login/cuidado", "/login?care=1", "/invite/care/[token]", "/reset-password/care/[token]", "/cuidado/perfil", "/cuidado/bienvenida", "/cuidado/agregar"]]] },
  { id: "L7", titulo: "Cuidado: inicio y seguimiento", mockups: [["16-cuidado-inicio", "Inicio del cuidado", "cuidado", ["/cuidado", "/cuidado/[circleId]", "/cuidado/avisos/[id]"]], ["17-medicacion-indicaciones", "Medicación, indicaciones, turnos y trámites", "cuidado", ["secciones del círculo"]], ["18-habitos-avisos", "Hábitos, avisos e integrantes", "cuidado", ["secciones del círculo"]]] },
  { id: "L8", titulo: "Cuidado: diario, bienestar, gastos y resto", mockups: [["19-diario", "Diario y resumen para el médico", "cuidado", ["/cuidado/[circleId]/diario", "/cuidado/diario"]], ["20-bienestar", "Bienestar", "cuidado", ["/cuidado/bienestar"]], ["21-gastos", "Gastos", "cuidado", ["/cuidado/[circleId]/gastos", "/cuidado/gastos"]], ["22-para-vos-red", "Para vos y red", "cuidado", ["/cuidado/para-vos", "/cuidado/red"]]] },
  { id: "L9", titulo: "Cuidado: escritorio e identidad de marca", nota: "Feedback de la CEO del 29/10", mockups: [["23-cuidado-marca-escritorio", "Menú de escritorio y secciones de la persona", "cuidado", ["shell de /cuidado", "/cuidado/[circleId]/*"]], ["24-cuidado-sumar-persona", "Sumar a otra persona y Mi perfil en el marco", "cuidado", ["/cuidado/agregar", "/cuidado/perfil"]], ["25-cuidado-identidad", "Identidad «Bandada al amanecer» en el cuidado", "cuidado", ["tokens del cuidado", "/cuidado", "/cuidado/bienvenida"]]] },
]

const VIEWS = {
  medico: {
    fundamentos: ["Componentes actuales (recortes)", ["varias"], ["00"]],
    acceso: ["Acceso de profesionales", ["/login"], ["02"]],
    invitacion: ["Invitación de personal", ["/invite/[token]"], ["02"]],
    recuperacion: ["Recuperar contraseña", ["/reset-password/[token]"], ["02"]],
    cuenta: ["Menú Mi cuenta", ["shell"], ["01"]],
    inicio: ["Inicio · Tu día", ["/"], ["04"]],
    pacientes: ["Pacientes", ["/patients", "/patients/new"], ["05", "07"]],
    paciente: ["Ficha del paciente", ["/patients/[id]", "/patients/[id]/care-summaries"], ["06", "07"]],
    consultas: ["Consultas", ["/consultations"], ["08"]],
    "nueva-consulta": ["Nueva consulta", ["/consultations/new"], ["08", "07"]],
    consulta: ["Consulta por voz", ["/consultations/[id]"], ["09a", "09b"]],
    entregas: ["Entrega al cuidado", ["/consultations/[id]/care-deliveries"], ["10"]],
    metricas: ["Métricas", ["/metrics", "/metrics/records"], ["12"]],
    perfil: ["Perfil del médico", ["/profile"], ["03"]],
    admin: ["Administración", ["/admin", "/admin/hospitals", "/admin/cuidado"], ["13"]],
    agenda: ["Agenda (demo, médico)", ["/schedule"], ["11"]],
    secretaria: ["Secretaría (demo)", ["/schedule", "/patients", "/profile"], ["11", "05", "03"]],
  },
  cuidado: {
    fundamentos: ["Componentes actuales (recortes)", ["varias"], ["14"]],
    landing: ["Presentación y planes", ["/login/cuidado", "/login/cuidado/conoce", "/login/cuidado/planes", "/login/cuidado/prueba-vencida"], ["15"]],
    acceso: ["Ingreso, invitación y recuperación", ["/login?care=1", "/invite/care/[token]", "/reset-password/care/[token]"], ["15"]],
    yo: ["Inicio · Yo (cuidadora)", ["/cuidado"], ["16"]],
    circulo: ["Inicio de un círculo", ["/cuidado/[circleId]"], ["16", "17", "18"]],
    paciente: ["Inicio · paciente titular", ["/cuidado"], ["16"]],
    "sin-acceso": ["Cuenta sin accesos de cuidado", ["/cuidado"], ["16"]],
    aviso: ["Aviso abierto", ["/cuidado/avisos/[id]"], ["16"]],
    diario: ["Diario", ["/cuidado/[circleId]/diario", "/cuidado/diario"], ["19"]],
    gastos: ["Gastos", ["/cuidado/[circleId]/gastos", "/cuidado/gastos"], ["21"]],
    bienestar: ["Bienestar", ["/cuidado/bienestar"], ["20"]],
    "para-vos": ["Para vos", ["/cuidado/para-vos"], ["22"]],
    red: ["Red", ["/cuidado/red"], ["22"]],
    perfil: ["Perfil y registro", ["/cuidado/perfil"], ["15"]],
    bienvenida: ["Bienvenida", ["/cuidado/bienvenida"], ["15"]],
    agregar: ["Sumar a otra persona", ["/cuidado/agregar"], ["15"]],
    cuenta: ["Salir", ["shell"], ["14"]],
  },
}
const STATE_LABELS = {
  normal: "Normal", error: "Error", valida: "Enlace válido", invalida: "Enlace no válido", vacio: "Sin datos", "con-datos": "Con datos", seguimiento: "Detalle de seguimiento",
  busqueda: "Búsqueda", "busqueda-error": "Búsqueda con error", menu: "Menú abierto", lista: "Lista", "vista-rapida": "Ficha rápida", datos: "Datos del paciente", historial: "Historial",
  alta: "Alta completa", ficha: "Ficha", edicion: "Edición", "resumenes-cuidado": "Resúmenes del cuidado", seleccion: "Elegir paciente", "alta-breve": "Alta breve", inicial: "Lista para grabar",
  grabando: "Grabando", pausa: "En pausa", recuperacion: "Retomar grabación", procesando: "Preparando con IA", "error-analisis": "Análisis no disponible", manual: "Completar por escrito",
  revision: "Revisión (página completa)", "revision-pantalla": "Revisión (primera pantalla)", antecedente: "Detalle de un antecedente", "agregar-diagnostico": "Agregar diagnóstico", finalizando: "Finalizando",
  confirmada: "Confirmada", correccion: "Corrección", personalizar: "Personalizar", registros: "Registros", vacias: "Sin datos", medico: "Médico", hospitales: "Hospitales y personal", cuidado: "Accesos de cuidado",
  dia: "Día", semana: "Semana", mes: "Mes", recepcion: "Recepción", controles: "Controles pendientes", turno: "Detalle de turno", "nuevo-turno": "Nuevo turno", horarios: "Horarios y ausencias",
  agenda: "Agenda", pacientes: "Pacientes", perfil: "Perfil", codigo: "Código de invitación", conoce: "Conocé", planes: "Planes", "prueba-vencida": "Prueba vencida", ingresar: "Ingresar",
  invitacion: "Crear cuenta", "invitacion-invalida": "Invitación no válida", "recuperacion-invalida": "Recuperación no válida", pantalla: "Primera pantalla", "todo-abierto": "Todo desplegado",
  "marcar-hoy": "Confirmar «marcar hoy»", "detalle-medicacion": "Detalle de medicación", "avisos-desplegados": "Avisos desplegados", "no-disponible": "No disponible", circulo: "Del círculo", nueva: "Nueva observación",
  "enviar-medico": "Enviar al médico", yo: "Yo", formulario: "Formulario", "legacy-abierto": "Panel anterior desplegado", registro: "Registro", salir: "Confirmar salida", personal: "Personal sin vínculos",
}
const label = (s) => STATE_LABELS[s] ?? s.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
const STATE_TEXT = { pendiente: "Pendiente de aprobación", aprobado: "Aprobado", "con-cambios": "Con cambios pedidos", rechazado: "Rechazado", "sin-mockup": "En preparación" }

// Mockups existentes y su estado
const metas = {}
for (const f of fs.readdirSync(path.join(ROOT, "mockups"))) {
  if (!/^\d.*\.html$/.test(f) || f.includes(".despues")) continue
  const html = fs.readFileSync(path.join(ROOT, "mockups", f), "utf8")
  const m = html.match(/<script type="application\/json" id="meta">([\s\S]*?)<\/script>/)
  if (m) metas[f.replace(/\.html$/, "")] = { ...JSON.parse(m[1]), archivo: `mockups/${f}` }
}
// Capturas "antes"
const capturas = {}
for (const side of ["medico", "cuidado"]) {
  const file = path.join(ROOT, "antes", side, "results.json")
  capturas[side] = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).captures : []
}
const byView = (side) => {
  const out = {}
  for (const c of capturas[side]) {
    out[c.view] ??= {}
    out[c.view][c.state] ??= []
    out[c.view][c.state].push(c)
  }
  return out
}
const lotes = LOTES.map((l) => ({ ...l, mockups: l.mockups.map(([id, titulo, lado, rutas]) => ({ id, titulo, lado, rutas, ...(metas[id] ? { archivo: metas[id].archivo, estado: metas[id].estado, version: metas[id].version, implementacion: metas[id].implementacion ?? null } : { estado: "sin-mockup" }) })) }))
const totalCapturas = capturas.medico.length + capturas.cuidado.length
const totalVistas = Object.keys(byView("medico")).filter((v) => v !== "fundamentos").length + Object.keys(byView("cuidado")).filter((v) => v !== "fundamentos").length
const totalMockups = lotes.reduce((n, l) => n + l.mockups.length, 0)
const listos = lotes.reduce((n, l) => n + l.mockups.filter((m) => m.estado !== "sin-mockup").length, 0)
const aprobados = lotes.reduce((n, l) => n + l.mockups.filter((m) => m.estado === "aprobado").length, 0)

const PRINCIPIOS = [
  ["P1", "Revisión de documentos de IA", "Lo de mayor consecuencia primero; ver qué propuso la IA y qué falta revisar."],
  ["P2", "Transparencia de la IA", "Decir qué hizo, con qué fuentes y qué pasa al confirmar; corregir es tan fácil como aceptar."],
  ["P3", "Color y estado", "Nunca solo color: número, texto o ícono. Etiquetas de estado como adjetivos y sin enlace."],
  ["P4", "Tareas largas", "Partir en pasos o secciones con estado mínimo; avanzar en cualquier orden y retomar."],
  ["P5", "Personas mayores y cuidadores", "Texto ≥16 px, objetivos de 44 px, íconos con texto, errores visibles; vista simple para la persona cuidada."],
  ["P6", "Navegación móvil", "Barra inferior de 2 a 5 destinos con texto; el resto en «Más»."],
  ["P7", "Accesibilidad WCAG 2.2", "Foco nunca tapado, alternativa a arrastrar, ayuda en el mismo lugar, no reingresar datos."],
  ["P8", "Grabación de voz", "Estado inequívoco, tiempo legible, interrupciones visibles; avisos técnicos solo si piden acción."],
  ["P9", "Lenguaje claro en salud", "Nada de identificadores internos, fechas ISO ni jerga del sistema."],
]

const head = (title, fragment = false) => `${fragment ? "" : `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
`}<meta name="claude:viewport-fit-sides" content="cover">
<title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="mockups/_galeria.css">`
const doc = (title, body) => `<!doctype html>\n<html lang="es">\n<head>\n${head(title)}\n</head>\n<body>\n${body}\n</body>\n</html>\n`

function indexBody() {
  const mockCard = (m) => {
    const inner = `<header><h3>${esc(m.titulo)}</h3><span class="pill" data-state="${m.estado}">${STATE_TEXT[m.estado] ?? m.estado}${m.version ? ` · v${m.version}` : ""}</span></header>
      <p class="routes">${m.rutas.map(esc).join(" · ")}</p>
      <p class="small muted">${m.archivo ? `<a href="${m.archivo}">Abrir mockup · antes, después y por qué</a>` : "Se prepara cuando se aprueben los lotes anteriores."}</p>${m.implementacion ? `<p class="small"><span class="pill" data-state="aprobado">Implementado</span> <span class="muted">rama <code>${esc(m.implementacion.rama)}</code></span></p>` : ""}`
    return `<article class="mock">${inner}</article>`
  }
  return `<header class="g-top"><div class="wrap"><nav class="g-crumbs" aria-label="Ruta"><strong>Rework UX BataGris</strong><span aria-hidden="true">·</span><span>médico y cuidado</span></nav><span class="g-spacer"></span><a class="small" href="relevamiento.html">Relevamiento de vistas</a></div></header>
<main class="wrap">
  <section class="lead">
    <p class="eyebrow">Rediseño integral de la experiencia · iniciado el 21/10/2026</p>
    <h1>Mockups por vista, aprobados uno por uno</h1>
    <p>Cada mockup compara la captura real de hoy con la propuesta y explica cada cambio: qué principio aplica, qué problema resuelve y qué restricción respeta. Nada se implementa sin tu aprobación. Los datos son ficticios.</p>
  </section>
  <section class="card stats" aria-label="Avance">
    <div><strong>${totalVistas}</strong><span>vistas relevadas</span></div>
    <div><strong>${totalCapturas}</strong><span>capturas del estado actual</span></div>
    <div><strong>${listos} de ${totalMockups}</strong><span>mockups listos para revisar</span></div>
    <div><strong>${aprobados}</strong><span>aprobados</span></div>
  </section>
  ${lotes.map((l) => `<section class="lote" aria-labelledby="lote-${l.id}"><div class="lote-head"><p class="eyebrow">${l.id}</p><h2 id="lote-${l.id}">${esc(l.titulo)}</h2>${l.nota ? `<span class="small muted">${esc(l.nota)}</span>` : ""}</div><div class="mock-list">${l.mockups.map(mockCard).join("")}</div></section>`).join("\n  ")}
  <section class="grid2">
    <div class="card"><h2 class="eyebrow">Principios que guían cada cambio</h2><ul class="plain" style="margin-top:.5rem">${PRINCIPIOS.map(([c, t, d]) => `<li><span class="chip">${c}</span> <strong>${esc(t)}.</strong> <span class="muted">${esc(d)}</span></li>`).join("")}</ul></div>
    <div class="card"><h2 class="eyebrow">Cómo aprobar</h2><p>Abrí cada mockup del lote y respondé por vista: <code>aprobado</code>, <code>con cambios: …</code> o <code>rechazado: …</code>. Cada decisión queda registrada con fecha y versión. Cuando todas las vistas de un lote están aprobadas, se implementa ese lote en una rama propia y se compara lo implementado con el mockup aprobado.</p><p class="small muted" style="margin-top:.75rem">Las restricciones clínicas y de privacidad (una sola confirmación al finalizar, prioridad con número y etiqueta, diagnósticos presuntivos, sin puntajes en el cuidado, entre otras) se verifican en cada mockup.</p></div>
  </section>
</main>`
}

function relevamientoBody() {
  const side = (key, titulo) => {
    const views = byView(key)
    const order = Object.keys(VIEWS[key]).filter((v) => views[v])
    const extra = Object.keys(views).filter((v) => !VIEWS[key][v])
    return `<section aria-labelledby="lado-${key}" class="lote"><div class="lote-head"><p class="eyebrow">${key === "medico" ? "Lado médico" : "Portal de cuidado"}</p><h2 id="lado-${key}">${titulo}</h2><span class="small muted">${capturas[key].length} capturas</span></div>
    ${[...order, ...extra].map((v) => {
      const [t, rutas, mocks] = VIEWS[key][v] ?? [v, [], []]
      const states = views[v]
      return `<article class="view" id="${key}-${v}"><div class="view-head"><h3>${esc(t)}</h3><span class="routes mono small muted">${rutas.map(esc).join(" · ")}</span><span class="small muted">Mockup ${mocks.join(", ")}</span></div><div class="states">${Object.entries(states).map(([s, caps]) => {
        const sorted = [...caps].sort((a, b) => a.width - b.width)
        const thumb = sorted.find((c) => c.width === 390) ?? sorted[0]
        return `<div class="state"><a class="thumb" href="antes/${key}/${thumb.file}"><img src="antes/${key}/${thumb.file}" alt="${esc(t)} · ${esc(label(s))} · ${thumb.width} px" loading="lazy"></a><p><strong>${esc(label(s))}</strong></p><p class="widths">${sorted.map((c) => `<a href="antes/${key}/${c.file}">${c.width} px</a>`).join("")}</p></div>`
      }).join("")}</div></article>`
    }).join("")}</section>`
  }
  return `<header class="g-top"><div class="wrap"><nav class="g-crumbs" aria-label="Ruta"><a href="index.html">Rework UX BataGris</a><span aria-hidden="true">›</span><strong>Relevamiento de vistas</strong></nav></div></header>
<main class="wrap">
  <section class="lead"><p class="eyebrow">Estado actual · app local con datos ficticios · 21/10/2026</p><h1>Relevamiento de vistas</h1><p>Cada vista del producto capturada tal como funciona hoy, en sus estados principales. Las capturas de página completa se estiran a la altura del contenido para que las barras fijas queden abajo, como en el uso real. Tocá una imagen para verla completa.</p></section>
  ${side("medico", "Médico, secretaría y administración")}
  ${side("cuidado", "Pacientes y cuidadores")}
  <section class="card small muted"><p>Capturas generadas con <code>scripts/capture-rework-before.mjs</code> y <code>scripts/capture-rework-before-care.mjs</code> sobre el build de producción local. No incluyen Safari ni iOS. La consulta confirmada vista por otro profesional y el aviso abierto desde una notificación no se capturaron: requieren datos que el script no fabrica y se maquetan directamente en "Después".</p></section>
</main>`
}

fs.writeFileSync(path.join(ROOT, "index.html"), doc("Rework UX BataGris", indexBody()))
fs.writeFileSync(path.join(ROOT, "relevamiento.html"), doc("Relevamiento de vistas", relevamientoBody()))
if (artifactDir) {
  fs.mkdirSync(artifactDir, { recursive: true })
  fs.writeFileSync(path.join(artifactDir, "index.html"), `${head("Rework UX BataGris", true)}\n${indexBody()}\n`)
}
const manifest = { generado: new Date().toISOString(), lotes, capturas: { medico: capturas.medico.length, cuidado: capturas.cuidado.length } }
fs.writeFileSync(path.join(ROOT, "manifest.json"), JSON.stringify(manifest, null, 2))

const md = [`# Inventario de vistas`, ``, `Generado por \`scripts/build-rework-index.mjs\`. No editar a mano: cambiar los datos del script o el bloque \`#meta\` de cada mockup.`, ``, `## Mockups por lote`, ``, `| Lote | Mockup | Rutas | Estado |`, `|---|---|---|---|`,
  ...lotes.flatMap((l) => l.mockups.map((m) => `| ${l.id} ${l.titulo} | ${m.archivo ? `[${m.id}](${m.archivo})` : m.id} · ${m.titulo} | ${m.rutas.map((r) => `\`${r}\``).join(", ")} | ${STATE_TEXT[m.estado] ?? m.estado}${m.version ? ` v${m.version}` : ""} |`)),
  ``, `## Vistas relevadas`, ``, `| Lado | Vista | Rutas | Estados capturados | Mockups |`, `|---|---|---|---|---|`,
  ...["medico", "cuidado"].flatMap((side) => Object.entries(byView(side)).map(([v, states]) => { const [t, rutas, mocks] = VIEWS[side][v] ?? [v, [], []]; return `| ${side === "medico" ? "Médico" : "Cuidado"} | ${t} | ${rutas.map((r) => `\`${r}\``).join(", ")} | ${Object.keys(states).map(label).join(", ")} | ${mocks.join(", ")} |` })),
  ``, `Capturas: ${capturas.medico.length} del lado médico y ${capturas.cuidado.length} del portal de cuidado, en [antes/](antes/).`, ``]
fs.writeFileSync(path.join(ROOT, "INVENTARIO.md"), md.join("\n"))
console.log(`Índice: ${listos}/${totalMockups} mockups · ${totalVistas} vistas · ${totalCapturas} capturas`)
