import "server-only"
import fs from "node:fs"
import path from "node:path"
import * as fontkit from "fontkit"

// Twemoji 15.1.0 graphics (CC-BY 4.0, jdecked/twemoji), vendored so PDFs never fetch remote assets.
const EMOJI_DIR = path.join(process.cwd(), "public/care/emoji/72x72")
const FONT_FILE = path.join(process.cwd(), "public/care/fonts/dm-sans-400.ttf")
export const EMOJI_PLACEHOLDER = "[emoji]"
export const GLYPH_PLACEHOLDER = "[?]"
// RGI_Emoji needs the v flag (Node 20+); built at runtime because the TS target predates ES2024.
const emojiPattern = new RegExp("\\p{RGI_Emoji}", "gv")
let font: fontkit.Font | null = null
const glyphs = () => (font ??= fontkit.openSync(FONT_FILE))

const codePoints = (value: string) =>
  Array.from(value, (c) => c.codePointAt(0)!.toString(16)).join("-")

// Twemoji file names drop U+FE0F except inside some ZWJ sequences.
export function emojiAsset(code: string): string | null {
  for (const candidate of [code, code.replace(/-fe0f/g, ""), code.replace(/^fe0f-|-fe0f$/g, "")]) {
    const file = path.join(EMOJI_DIR, `${candidate}.png`)
    if (/^[0-9a-f-]+$/.test(candidate) && fs.existsSync(file)) return file
  }
  return null
}

function safeChars(value: string): [string, boolean] {
  let out = "",
    replaced = false
  for (const ch of value) {
    const cp = ch.codePointAt(0)!
    if (cp < 0x20 || /\s/u.test(ch) || glyphs().hasGlyphForCodePoint(cp)) out += ch
    else if (cp === 0xfe0f || cp === 0x200d) continue
    else {
      out += GLYPH_PLACEHOLDER
      replaced = true
    }
  }
  return [out, replaced]
}

// Keeps emojis that have a vendored image and marks everything the PDF font cannot draw,
// instead of letting the renderer emit unrelated glyphs.
export function pdfSafeText(value: string): { text: string; replaced: boolean } {
  let text = "",
    replaced = false,
    last = 0
  for (const match of value.matchAll(emojiPattern)) {
    const [before, a] = safeChars(value.slice(last, match.index))
    text += before
    replaced ||= a
    if (emojiAsset(codePoints(match[0]))) text += match[0]
    else {
      text += EMOJI_PLACEHOLDER
      replaced = true
    }
    last = match.index + match[0].length
  }
  const [rest, b] = safeChars(value.slice(last))
  return { text: text + rest, replaced: replaced || b }
}
