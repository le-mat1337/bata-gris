// HAL-20: camera photos above 3 MiB are scaled/re-encoded on the device before upload.
import assert from "node:assert/strict"
import fs from "node:fs"
import { execFileSync } from "node:child_process"
import ts from "typescript"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const dir = fs.mkdtempSync("/tmp/care-photo-")
// A noisy 4080x3072 JPEG behaves like a mid-range phone photo (> 3 MiB) and carries EXIF orientation 6.
execFileSync("magick", ["-size", "4080x3072", "plasma:", "-attenuate", "0.6", "+noise", "Gaussian", "-quality", "95", `${dir}/camera.jpg`])
execFileSync("exiftool", ["-q", "-overwrite_original", "-Orientation=6", "-n", "-GPSLatitude=-26.8", "-GPSLatitudeRef=S", `${dir}/camera.jpg`])
const camera = fs.readFileSync(`${dir}/camera.jpg`)
assert(camera.length > 3 * 1024 * 1024, `Fixture exceeds 3 MiB (${camera.length})`)
const source = ts.transpileModule(fs.readFileSync("lib/care/image-prepare.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(/import \{ MAX_ATTACHMENT_BYTES \} from "\.\/instructions"/, "const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024")
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
try {
  const page = await browser.newPage()
  await page.route("https://qa.invalid/**", (r) =>
    r.request().url().endsWith("/camera.jpg")
      ? r.fulfill({ body: camera, contentType: "image/jpeg" })
      : r.fulfill({ body: "<html><body></body></html>", contentType: "text/html" }),
  )
  await page.goto("https://qa.invalid/")
  const result = await page.evaluate(
    async ({ source }) => {
      const mod = await import(URL.createObjectURL(new Blob([source], { type: "text/javascript" })))
      const file = new File([await (await fetch("/camera.jpg")).blob()], "IMG_0001.jpg", { type: "image/jpeg" })
      const out = await mod.preparePhoto(file)
      const bitmap = await createImageBitmap(out)
      const head = new Uint8Array(await out.slice(0, 64 * 1024).arrayBuffer())
      const text = new TextDecoder("latin1").decode(head)
      let rejected = ""
      try { await mod.preparePhoto(new File([new Uint8Array([1, 2, 3])], "x.heic", { type: "image/heic" })) } catch (e) { rejected = e.message }
      return { name: out.name, type: out.type, size: out.size, width: bitmap.width, height: bitmap.height, exif: text.includes("Exif"), rejected }
    },
    { source },
  )
  assert.equal(result.type, "image/jpeg")
  assert.equal(result.name, "IMG_0001.jpg")
  assert(result.size <= 3 * 1024 * 1024 * 0.93, `Prepared under target (${result.size})`)
  assert(result.height > result.width, `EXIF orientation applied (${result.width}x${result.height})`)
  assert(Math.max(result.width, result.height) <= 2560, "Longest side capped")
  assert(!result.exif, "EXIF/GPS metadata dropped")
  assert.match(result.rejected, /HEIC/)
  console.log(`HAL-20 photo prepare: ${camera.length} B camera JPEG -> ${result.size} B ${result.width}x${result.height}, oriented, no EXIF, HEIC rejected PASS`)
} finally {
  await browser.close()
  fs.rmSync(dir, { recursive: true, force: true })
}
