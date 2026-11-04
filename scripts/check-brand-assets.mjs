// Recursos de marca (CU-13, ADR-035): íconos, favicon e imágenes generados desde el logo de la CEO con
// scripts/brand/make-icons.mjs. Sin navegador ni servidor. Uso: npm run test:brand
import fs from "node:fs"
import assert from "node:assert/strict"
import sharp from "sharp"
import { load } from "./lib/load-ts.mjs"

const checks = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }

// Cada salida existe y mide lo pedido.
const SIZES = {
  "public/brand/icon-192.png": [192, 192],
  "public/brand/icon-512.png": [512, 512],
  "public/brand/maskable-192.png": [192, 192],
  "public/brand/maskable-512.png": [512, 512],
  "public/brand/logo-hero.png": [600, 600],
  "public/brand/logo-hero.webp": [600, 600],
  "public/brand/mascota.webp": [219, 320],
  "app/icon.png": [32, 32],
  "app/apple-icon.png": [180, 180],
  "app/opengraph-image.jpg": [1200, 630],
}
for (const [file, [w, h]] of Object.entries(SIZES)) {
  assert(fs.existsSync(file), `falta ${file}`)
  const meta = await sharp(file).metadata()
  assert.deepEqual([meta.width, meta.height], [w, h], `${file} mide ${meta.width}×${meta.height}`)
}
ok("Íconos, imagen para compartir, logo de la portada y mascota en WebP con sus medidas")

// El ícono para iPhone y la imagen para compartir son opacos: iOS y las redes ponen fondo negro a lo transparente.
for (const file of ["app/apple-icon.png", "app/opengraph-image.jpg"]) assert.equal((await sharp(file).metadata()).hasAlpha, false, `${file} tiene transparencia`)
// El logo de la portada se difumina en círculo: esquinas transparentes.
for (const file of ["public/brand/logo-hero.png", "public/brand/logo-hero.webp"]) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert.equal(info.channels, 4)
  assert.equal(data[3], 0, `${file}: la esquina no es transparente`)
}
ok("Ícono de iPhone e imagen para compartir opacos; logo de la portada con esquinas transparentes")

// favicon.ico con dos imágenes (16 y 32 px).
const ico = fs.readFileSync("app/favicon.ico")
assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], "app/favicon.ico no es un ICO")
assert.equal(ico.readUInt16LE(4), 2, "app/favicon.ico debe tener 16 y 32 px")
ok("favicon.ico con 16 y 32 px")

// Píxeles claros (figura o texto) de un PNG: suma RGB > 240, el fondo violeta noche ronda 80.
async function claros(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const at = (x, y) => { const i = (y * info.width + x) * info.channels; return data[i] + data[i + 1] + data[i + 2] > 240 }
  return { at, width: info.width, height: info.height }
}
// Los íconos llevan la figura sola, centrada y entera: la cabeza en el eje, nada claro en el borde
// (ni el texto «LA BATA GRIS» abajo ni brazos cortados arriba o a los costados).
for (const file of ["public/brand/icon-512.png", "public/brand/maskable-512.png", "app/apple-icon.png"]) {
  const { at, width, height } = await claros(file)
  const borde = Math.round(width * 0.04)
  let tocaBorde = false
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
    if ((x < borde || y < borde || x >= width - borde || y >= height - borde) && at(x, y)) tocaBorde = true
  assert(!tocaBorde, `${file}: hay figura o texto en el borde`)
  let cabeza = false
  for (let y = 0; y < height / 2; y++) if (at(Math.round(width / 2), y)) cabeza = true
  assert(cabeza, `${file}: la cabeza no está en el eje: la figura no está centrada`)
}
ok("Los íconos muestran la figura sola, centrada y sin tocar el borde")
// La imagen para compartir y el logo de la portada muestran el texto completo: la «L» y la «S» no se difuminan.
for (const [file, frac] of [["app/opengraph-image.jpg", 0], ["public/brand/logo-hero.png", 0]]) {
  const { at, width, height } = await claros(file)
  let minX = width, maxX = 0
  for (let y = Math.round(height * 0.55); y < height; y++) for (let x = 0; x < width; x++) if (at(x, y)) { minX = Math.min(minX, x); maxX = Math.max(maxX, x) }
  assert(maxX > minX, `${file}: no se ve el texto`)
  // El texto es simétrico respecto del centro: si un extremo se borra, queda descentrado.
  assert(Math.abs((minX + maxX) / 2 - width / 2) < width * 0.02 + frac, `${file}: el texto está recortado o descentrado (${minX}–${maxX})`)
}
ok("La imagen para compartir y el logo de la portada muestran «LA BATA GRIS» completo")

// WhatsApp no muestra la vista previa de imágenes de más de ~300 KB: la imagen para compartir va en JPEG y una sola.
assert(fs.existsSync("app/opengraph-image.jpg"), "falta app/opengraph-image.jpg")
assert(!fs.existsSync("app/opengraph-image.png"), "dos imágenes para compartir")
assert(fs.statSync("app/opengraph-image.jpg").size < 300_000, `app/opengraph-image.jpg pesa ${fs.statSync("app/opengraph-image.jpg").size} bytes`)
ok("Imagen para compartir en JPEG, por debajo de 300 KB")

// Manifests: el de cuidado conserva su identidad (la PWA ya instalada en Android sigue siendo una sola);
// el médico nace con id fijo. Ambos con el logo, ícono adaptable de 512 y cada ícono con la medida que declara.
const care = JSON.parse(fs.readFileSync("public/care.webmanifest", "utf8"))
const medico = JSON.parse(fs.readFileSync("public/medico.webmanifest", "utf8"))
assert.deepEqual([care.id, care.start_url, care.scope], ["/cuidado", "/cuidado", "/cuidado"], "cambió la identidad de la PWA de cuidado")
assert.deepEqual([medico.id, medico.start_url, medico.scope, medico.name, medico.display], ["/medico", "/inicio", "/", "BataGris", "standalone"])
for (const m of [care, medico]) {
  assert(m.icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512"), `${m.name}: falta el ícono adaptable de 512`)
  assert(m.icons.some((i) => (i.purpose ?? "any") === "any" && i.sizes === "192x192"), `${m.name}: falta el ícono de 192`)
  for (const i of m.icons) {
    assert(i.src.startsWith("/brand/"), `${m.name}: ${i.src} no es el logo`)
    const [w, h] = i.sizes.split("x").map(Number)
    const meta = await sharp("public" + i.src).metadata()
    assert.deepEqual([meta.width, meta.height], [w, h], `${i.src} no mide ${i.sizes}`)
  }
}
ok("Manifests: cuidado conserva id, inicio y alcance; médico con id /medico; íconos del logo con sus medidas")

// El service worker solo cambia el ícono de la notificación: sigue sin fetch ni caché (C-12).
const sw = fs.readFileSync("public/care-sw.js", "utf8")
assert.match(sw, /icon: "\/brand\/icon-192\.png"/)
assert.doesNotMatch(sw, /addEventListener\("fetch"|caches\./)
ok("Notificaciones con el logo; el service worker sigue sin fetch ni caché")

// Cuándo se ofrece instalar: diálogo nativo si el navegador lo dio, pasos de Safari en iPhone o iPad (incluido el iPad
// que se presenta como Mac), nada si ya está abierta como app o si el navegador no tiene vía de instalación.
const { isIos, installMode } = load("lib/pwa/platform.ts")
assert.equal(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", "iPhone", 5), true)
assert.equal(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5), true)
assert.equal(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0), false)
assert.equal(isIos("Mozilla/5.0 (Linux; Android 14)", "Linux armv8l", 5), false)
assert.equal(installMode({ standalone: true, canPrompt: true, ios: true }), "none")
assert.equal(installMode({ standalone: false, canPrompt: true, ios: true }), "native")
assert.equal(installMode({ standalone: false, canPrompt: false, ios: true }), "ios")
assert.equal(installMode({ standalone: false, canPrompt: false, ios: false }), "none")
ok("Instalar: nativo, pasos de iPhone o iPad, o nada cuando ya está instalada o no hay vía")

console.log(`\n${checks.length} comprobaciones OK`)
