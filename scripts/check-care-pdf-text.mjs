// HAL-19: PDF text keeps vendored emoji images and marks glyphs DM Sans cannot draw.
import assert from "node:assert/strict"
import path from "node:path"
import Module from "node:module"
import React from "react"
import { Document, Page, Text, Font, renderToBuffer } from "@react-pdf/renderer"
import { load } from "./lib/load-ts.mjs"
const loadModule = Module._load
Module._load = function (request, ...rest) {
  return request === "server-only" ? {} : loadModule.call(this, request, ...rest)
}
const { pdfSafeText, emojiAsset } = load("lib/reports/pdf-text.ts")
for (const code of ["1f48a", "1f600", "2764-fe0f", "1f468-200d-1f469-200d-1f467", "1f44d-1f3fd"])
  assert(emojiAsset(code), `Twemoji asset ${code}`)
assert.equal(emojiAsset("../../etc/passwd"), null, "Only hex code points")
assert.deepEqual(pdfSafeText("Nota 💊😀 ñ — €"), { text: "Nota 💊😀 ñ — €", replaced: false })
assert.deepEqual(pdfSafeText("Chino 中 ✓"), { text: "Chino [?] [?]", replaced: true })
assert.equal(pdfSafeText("Corazón ❤️ familia 👨‍👩‍👧").replaced, false)
Font.register({ family: "CareSummary", src: path.join(process.cwd(), "public/care/fonts/dm-sans-400.ttf") })
Font.registerEmojiSource({ builder: (code) => emojiAsset(code), withVariationSelectors: true })
const h = React.createElement
const pdf = await renderToBuffer(
  h(Document, null, h(Page, { style: { fontFamily: "CareSummary" } }, h(Text, null, pdfSafeText("QA 💊😀❤️").text))),
)
const images = pdf.toString("latin1").match(/\/Subtype \/Image/g)?.length ?? 0
assert(images >= 3, `Emoji images embedded (${images})`)
console.log("HAL-19 PDF text: Twemoji assets, safe placeholders and embedded emoji images PASS")

// HAL-C01: a long summary (real fictitious QA record, 36k characters) must page without react-pdf
// "unsupported number" errors. It failed with lineHeight on Page plus the fixed footer.
const { careSummaryPdf } = load("lib/reports/care-summary-pdf.tsx")
const { readFileSync } = await import("node:fs")
const fixture = JSON.parse(readFileSync("scripts/fixtures/care-summary-long.json", "utf8"))
const long = await careSummaryPdf(fixture, "es-AR")
const pages = long.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0
assert(pages > 3, `Long summary renders on several pages (${pages})`)
console.log(`HAL-C01 long summary PDF: ${pages} pages, ${long.length} bytes PASS`)
// ADR-042: the PDF is generated on request in the request locale, with the same projection as screen and copy.
const english = await careSummaryPdf(fixture, "en-US")
const enPages = english.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0
assert(enPages > 3, `English long summary renders on several pages (${enPages})`)
// The document title is stored as UTF-16BE: compare it in that encoding.
const utf16 = (text) => Buffer.from(text, "utf16le").swap16().toString("latin1")
assert(english.toString("latin1").includes(utf16("Care summary · contributions from the care circle")), "English PDF document title")
assert(long.toString("latin1").includes(utf16("Resumen del cuidado · aportes del círculo")), "Spanish PDF document title unchanged")
console.log(`ADR-042 English long summary PDF: ${enPages} pages, ${english.length} bytes PASS`)
