// Recursos de marca (CU-13, ADR-035): íconos, favicon e imágenes generados desde el logo de la CEO con
// scripts/brand/make-icons.mjs. Sin navegador ni servidor. Uso: npm run test:brand
import fs from "node:fs"
import assert from "node:assert/strict"
import sharp from "sharp"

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
  "app/opengraph-image.png": [1200, 630],
}
for (const [file, [w, h]] of Object.entries(SIZES)) {
  assert(fs.existsSync(file), `falta ${file}`)
  const meta = await sharp(file).metadata()
  assert.deepEqual([meta.width, meta.height], [w, h], `${file} mide ${meta.width}×${meta.height}`)
}
ok("Íconos, imagen para compartir, logo de la portada y mascota en WebP con sus medidas")

// El ícono para iPhone y la imagen para compartir son opacos: iOS y las redes ponen fondo negro a lo transparente.
for (const file of ["app/apple-icon.png", "app/opengraph-image.png"]) assert.equal((await sharp(file).metadata()).hasAlpha, false, `${file} tiene transparencia`)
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
for (const [file, frac] of [["app/opengraph-image.png", 0], ["public/brand/logo-hero.png", 0]]) {
  const { at, width, height } = await claros(file)
  let minX = width, maxX = 0
  for (let y = Math.round(height * 0.55); y < height; y++) for (let x = 0; x < width; x++) if (at(x, y)) { minX = Math.min(minX, x); maxX = Math.max(maxX, x) }
  assert(maxX > minX, `${file}: no se ve el texto`)
  // El texto es simétrico respecto del centro: si un extremo se borra, queda descentrado.
  assert(Math.abs((minX + maxX) / 2 - width / 2) < width * 0.02 + frac, `${file}: el texto está recortado o descentrado (${minX}–${maxX})`)
}
ok("La imagen para compartir y el logo de la portada muestran «LA BATA GRIS» completo")

console.log(`\n${checks.length} comprobaciones OK`)
