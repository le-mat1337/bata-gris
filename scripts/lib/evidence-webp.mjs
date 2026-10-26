// Las capturas de evidencia se guardan en WebP para no inflar el repositorio (como las del rework).
import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
export function pngToWebp(dir) {
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith(".png"))) {
    const src = path.join(dir, name)
    execFileSync("magick", [src, "-quality", "82", src.replace(/\.png$/, ".webp")])
    fs.rmSync(src)
  }
}
