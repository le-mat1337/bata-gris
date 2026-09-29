import { directions } from "./color-directions.mjs"

export function renderColorGallery() {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>BataGris · Comparar identidades</title>
  <style>
    :root { color-scheme:light; font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; color:#1e293b; background:#f5f5f3; }
    * { box-sizing:border-box; } body { margin:0; } button,input,select { font:inherit; }
    a { color:#334155; text-underline-offset:3px; } a:hover { color:#0f172a; }
    :focus-visible { outline:3px solid #475569; outline-offset:4px; }
    header { border-bottom:1px solid #d8dde3; background:#fff; }
    .top { max-width:1560px; margin:auto; padding:18px 28px; display:flex; justify-content:space-between; align-items:center; gap:16px; }
    .brand { font-size:20px; font-weight:750; letter-spacing:-.6px; } .tag { font-size:12px; color:#526077; }
    main { max-width:1560px; margin:auto; padding:32px 28px 48px; }
    .eyebrow { font-size:11px; letter-spacing:1.5px; text-transform:uppercase; font-weight:700; color:#526077; margin:0 0 10px; }
    h1 { font-size:clamp(26px,3vw,38px); letter-spacing:-1.2px; margin:0 0 10px; line-height:1.15; }
    .intro { margin:0; color:#526077; font-size:15px; line-height:1.6; max-width:800px; }
    fieldset { border:0; padding:0; margin:0; min-width:0; } legend { font-size:12px; color:#526077; margin-bottom:10px; font-weight:650; }
    .choices { margin:26px 0 22px; } .choice-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)) 190px; gap:12px; }
    .choice { position:relative; display:block; border:1px solid #cbd5e1; border-radius:14px; padding:16px; background:white; cursor:pointer; }
    .choice:has(:checked) { border-color:#334155; box-shadow:0 0 0 1px #334155; }
    .choice:hover { background:#fafafa; } .choice:has(:focus-visible) { outline:3px solid #475569; outline-offset:4px; }
    .choice input { position:absolute; opacity:0; width:1px; height:1px; }
    .choice-title { display:flex; align-items:center; gap:10px; font-size:14px; font-weight:700; }
    .letter { display:grid; place-items:center; border-radius:7px; width:28px; height:28px; font-size:12px; background:#f1f5f9; }
    .choice:has(:checked) .letter { background:#1e293b; color:#fff; }
    .swatches { display:flex; align-items:center; gap:6px; margin-top:13px; }
    .swatch { width:22px; height:22px; border-radius:50%; border:1px solid #1e293b24; display:inline-block; }
    .swatches small { color:#526077; margin-left:4px; font-size:11px; }
    .reference { background:#eeefed; } .reference .letter { width:auto; padding:0 6px; }
    .toolbar { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:18px; margin-bottom:20px; }
    .screens { display:flex; flex-wrap:wrap; gap:8px; }.screens label { cursor:pointer; display:flex; align-items:center; gap:8px; min-height:44px; padding:10px 15px; border-radius:9px; background:white; border:1px solid #cbd5e1; font-size:14px; }
    input { accent-color:#334155; } .screens label:has(:checked) { border-color:#334155; font-weight:650; }
    .tools { display:flex; flex-wrap:wrap; gap:18px; align-items:center; font-size:13px; }
    .device { display:flex; align-items:center; gap:8px; } select { min-height:44px; border:1px solid #94a3b8; border-radius:8px; padding:8px 12px; background:white; color:#1e293b; }
    .comparison { display:flex; align-items:center; gap:8px; min-height:44px; cursor:pointer; }.comparison input { width:17px; height:17px; }
    .selected { margin:0 0 16px; color:#526077; font-size:14px; line-height:1.6; min-height:22px; }
    .previews { display:grid; grid-template-columns:minmax(0,1fr); gap:20px; align-items:start; }.previews.compare { grid-template-columns:repeat(2,minmax(0,1fr)); }
    figure { min-width:0; margin:0; } figcaption { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:10px; font-size:12px; }
    figcaption strong { font-weight:700; }.image-wrap { border:1px solid #cbd5e1; border-radius:12px; overflow:hidden; background:#fff; box-shadow:0 10px 35px #1e293b08; margin:auto; }
    .image-wrap img { display:block; width:100%; height:auto; } .mobile .image-wrap { max-width:390px; }
    .mobile figcaption { max-width:390px; margin-left:auto; margin-right:auto; }
    .capture-note { font-size:12px; color:#526077; margin:16px 0 0; line-height:1.6; }
    .criteria { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:20px; border-top:1px solid #cbd5e1; padding-top:24px; margin-top:28px; }
    .criteria h2 { font-size:14px; margin:0 0 7px; }.criteria p { font-size:13px; color:#526077; line-height:1.6; margin:0; }
    footer { margin-top:28px; padding-top:18px; border-top:1px solid #cbd5e1; font-size:12px; color:#526077; line-height:1.8; }
    [hidden] { display:none !important; }
    @media(max-width:1000px) { .choice-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    @media(max-width:650px) { .top { padding:16px; } main { padding:24px 16px; } .tag { max-width:150px; text-align:right; } .choice { padding:12px; } .choice-title { font-size:12px; gap:6px; } .swatches small { display:none; } .previews.compare { grid-template-columns:minmax(0,1fr); } .criteria { grid-template-columns:1fr; gap:16px; } .tools { gap:8px; } h1 { letter-spacing:-.6px; } }
  </style>
</head>
<body>
<header><div class="top"><span class="brand">BataGris<span style="font-weight:400;color:#64748b"> / Estudio de color</span></span><span class="tag">Primera iteración · Septiembre 2026</span></div></header>
<main>
  <p class="eyebrow">Identidad común · Color con propósito</p>
  <h1>Una identidad. Tres direcciones.</h1>
  <p class="intro">Compará las propuestas sobre las mismas pantallas. Buscamos una presencia atractiva y profesional, acciones reconocibles y una consulta cómoda de leer.</p>
  <fieldset class="choices"><legend>1. Elegí una dirección</legend><div class="choice-grid">
    ${[...directions.slice(1), directions[0]].map(p => `<label class="choice ${p.id === "actual" ? "reference" : ""}"><input type="radio" name="palette" value="${p.id}" ${p.id === "azul" ? "checked" : ""}><span class="choice-title"><span class="letter">${p.letter}</span>${p.label}</span><span class="swatches" aria-hidden="true"><span class="swatch" style="background:${p.primary}"></span><span class="swatch" style="background:${p.soft}"></span><span class="swatch" style="background:${p.background}"></span><small>${p.primary}</small></span></label>`).join("")}
  </div></fieldset>
  <div class="toolbar">
    <fieldset><legend>2. Explorá una pantalla</legend><div class="screens"><label><input type="radio" name="screen" value="inicio" checked>Inicio</label><label><input type="radio" name="screen" value="consulta">Consulta en revisión</label></div></fieldset>
    <div class="tools"><label class="device" for="device">Tamaño<select id="device"><option value="1440">Escritorio · 1440 px</option><option value="390">Móvil · 390 px</option></select></label><label class="comparison"><input id="compare" type="checkbox">Comparar con actual</label></div>
  </div>
  <p id="selected" class="selected" aria-live="polite"></p>
  <div id="previews" class="previews">
    <figure id="before" hidden><figcaption><strong>Referencia actual</strong><a id="before-full" target="_blank" rel="noopener">Pantalla completa ↗</a></figcaption><div class="image-wrap"><img id="before-img" alt=""></div></figure>
    <figure><figcaption><strong id="caption"></strong><a id="full" target="_blank" rel="noopener">Pantalla completa ↗</a></figcaption><div class="image-wrap"><img id="preview" alt=""></div></figure>
  </div>
  <p class="capture-note">Capturas de la aplicación con un caso ficticio idéntico. Los controles de esta galería funcionan; los botones dentro de las imágenes son parte de la captura. «Pantalla completa» permite revisar el contenido que queda más abajo.</p>
  <section class="criteria" aria-label="Criterios para comparar">
    <div><h2>Primera mirada</h2><p>¿Encontrás la acción principal antes que los elementos decorativos?</p></div>
    <div><h2>Lectura y claridad</h2><p>¿Podés recorrer la consulta sin que los encabezados compitan con el contenido?</p></div>
    <div><h2>Identidad y estados</h2><p>¿Se siente como un solo producto y siguen siendo claros los pendientes y las prioridades?</p></div>
  </section>
  <footer>Las propuestas son exploratorias. Una vez elegida la dirección, ajustaremos la intensidad y la extenderemos al resto del producto.<br>Referencias: <a href="https://linear.app/now/behind-the-latest-design-refresh">Linear · marzo de 2026</a> · <a href="https://design.google/library/expressive-material-design-google-research">Google · Material 3 Expressive</a> · <a href="https://carbondesignsystem.com/elements/color/overview/">IBM Carbon · Color</a></footer>
</main>
<script type="application/json" id="palettes">${JSON.stringify(directions)}</script>
<script>
  const palettes = JSON.parse(document.getElementById('palettes').textContent);
  const byId = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  function restore(name, allowed, fallback) {
    const value = allowed.includes(params.get(name)) ? params.get(name) : fallback;
    document.querySelector('input[name="' + name + '"][value="' + value + '"]').checked = true;
  }
  restore('palette', palettes.map(p => p.id), 'azul');
  restore('screen', ['inicio','consulta'], 'inicio');
  byId('device').value = params.get('device') === '390' ? '390' : '1440';
  byId('compare').checked = params.get('compare') === '1';
  function render() {
    const palette = palettes.find(p => p.id === document.querySelector('input[name="palette"]:checked').value);
    const scene = document.querySelector('input[name="screen"]:checked').value;
    const width = byId('device').value;
    const compare = byId('compare').checked && palette.id !== 'actual';
    byId('compare').disabled = palette.id === 'actual';
    byId('selected').textContent = palette.description;
    byId('caption').textContent = (palette.id === 'actual' ? '' : palette.letter + ' · ') + palette.label;
    const imageName = id => id + '-' + scene + '-' + width;
    byId('preview').src = imageName(palette.id) + '.png';
    byId('preview').alt = (scene === 'inicio' ? 'Inicio' : 'Consulta en revisión') + ' · ' + palette.label + ' · ' + width + ' píxeles';
    byId('full').href = imageName(palette.id) + '-completa.png';
    byId('before-img').src = imageName('actual') + '.png';
    byId('before-img').alt = (scene === 'inicio' ? 'Inicio' : 'Consulta en revisión') + ' · referencia actual · ' + width + ' píxeles';
    byId('before-full').href = imageName('actual') + '-completa.png';
    byId('before').hidden = !compare;
    byId('previews').className = 'previews' + (compare ? ' compare' : '') + (width === '390' ? ' mobile' : '');
    const query = new URLSearchParams({ palette:palette.id, screen:scene, device:width, compare:compare ? '1' : '0' });
    history.replaceState(null, '', '?' + query);
  }
  document.querySelectorAll('input,select').forEach(control => control.addEventListener('change', render));
  render();
</script>
</body></html>`
}
