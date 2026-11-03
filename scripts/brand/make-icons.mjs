// Genera los íconos, el favicon y las imágenes de marca desde el logo de la CEO (CU-13, ADR-035).
// Origen: docs/marca/origen/logo-2026-10-30.jpg (1254×1254, fondo violeta noche texturado). Idempotente.
// Uso: npm run brand:icons — después, npm run test:brand. Detalles en docs/marca/README.md.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync } from "node:child_process"
import sharp from "sharp"

const ORIGEN = "docs/marca/origen/logo-2026-10-30.jpg"
const MASCOTA = "public/care/brand/mascota.png"
// Violeta noche del brief web: es el fondo del JPEG alrededor del logo (medido: rgb 27, 12, 43).
const NOCHE = { r: 26, g: 12, b: 42 }
// Medidas del JPEG (píxeles claros). El texto «LA BATA GRIS» empieza en y = 890.
const FIGURA = { cx: 615, cy: 557, ancho: 575, recorte: { left: 268, top: 229, width: 694, height: 637 } }
const LOGO = { cx: 628, cy: 625, ancho: 921, recorte: { left: 120, top: 240, width: 1016, height: 760 } }
const MARGEN = 900 // lienzo liso alrededor del JPEG, para recortes más grandes que la imagen
const BORDE = 16 // ancho del difuminado del recorte, en píxeles del JPEG

const meta = await sharp(ORIGEN).metadata()
const LADO = meta.width + 2 * MARGEN

/** La pieza con sus bordes difuminados sobre un lienzo violeta noche liso: sin texto ajeno ni costuras. */
async function fuente(pieza) {
  const { width, height } = pieza.recorte
  const mascara = await sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#000"/>` +
      `<rect x="${BORDE}" y="${BORDE}" width="${width - 2 * BORDE}" height="${height - 2 * BORDE}" fill="#fff"/></svg>`,
  )).blur(BORDE / 2.5).extractChannel(0).toBuffer()
  const recorte = await sharp(ORIGEN).extract(pieza.recorte).joinChannel(mascara).png().toBuffer()
  const lienzo = await sharp({ create: { width: LADO, height: LADO, channels: 3, background: NOCHE } })
    .composite([{ input: recorte, left: pieza.recorte.left + MARGEN, top: pieza.recorte.top + MARGEN }])
    .png()
    .toBuffer()
  return sharp(lienzo).flatten({ background: NOCHE }).png().toBuffer()
}
const fuenteFigura = await fuente(FIGURA)
const fuenteLogo = await fuente(LOGO)

/** Recorte de la fuente centrado en la pieza, con el ancho justo para que la pieza ocupe la fracción `f`. */
function recorte(origen, pieza, f, aspecto = 1) {
  const ancho = Math.round(pieza.ancho / f), alto = Math.round(ancho / aspecto)
  return sharp(origen).extract({
    left: Math.round(pieza.cx + MARGEN - ancho / 2),
    top: Math.round(pieza.cy + MARGEN - alto / 2),
    width: ancho,
    height: alto,
  })
}

async function icono(salida, tam, f) {
  fs.mkdirSync(path.dirname(salida), { recursive: true })
  await recorte(fuenteFigura, FIGURA, f).resize(tam, tam).png({ compressionLevel: 9 }).toFile(salida)
}

/** Logo completo en un círculo que se desvanece en el borde, para fondos violeta con degradé. */
async function logoCircular(tam) {
  const mascara = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam}"><defs><radialGradient id="g">` +
      `<stop offset="86%" stop-color="#fff" stop-opacity="1"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/>` +
      `</radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  )
  const base = await recorte(fuenteLogo, LOGO, 0.66).resize(tam, tam).ensureAlpha().png().toBuffer()
  return sharp(base).composite([{ input: mascara, blend: "dest-in" }]).png().toBuffer()
}

await icono("public/brand/icon-192.png", 192, 0.78)
await icono("public/brand/icon-512.png", 512, 0.78)
await icono("public/brand/maskable-192.png", 192, 0.6)
await icono("public/brand/maskable-512.png", 512, 0.6)
await icono("app/icon.png", 32, 0.9)
await icono("app/apple-icon.png", 180, 0.78)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bg-favicon-"))
try {
  await icono(path.join(tmp, "16.png"), 16, 0.9)
  await icono(path.join(tmp, "32.png"), 32, 0.9)
  execFileSync("magick", [path.join(tmp, "16.png"), path.join(tmp, "32.png"), "app/favicon.ico"])
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}

// Imagen para compartir: el logo completo (671 px de alto en el JPEG) ocupa el 70 % del alto, sobre violeta noche.
// En JPEG: WhatsApp no muestra la vista previa de imágenes de más de ~300 KB y el PNG del fondo texturado pesaba 360 KB.
const fCompartir = (LOGO.ancho * 0.7 * 630) / (671 * 1200)
fs.rmSync("app/opengraph-image.png", { force: true })
await recorte(fuenteLogo, LOGO, fCompartir, 1200 / 630)
  .resize(1200, 630)
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile("app/opengraph-image.jpg")

const heroe = await logoCircular(600)
await sharp(heroe).png({ compressionLevel: 9 }).toFile("public/brand/logo-hero.png")
await sharp(heroe).webp({ quality: 85, alphaQuality: 90 }).toFile("public/brand/logo-hero.webp")
await sharp(MASCOTA).webp({ quality: 85, alphaQuality: 90 }).toFile("public/brand/mascota.webp")

console.log("Recursos de marca generados. Comprobar con: npm run test:brand")
