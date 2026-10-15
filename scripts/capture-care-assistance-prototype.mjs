// Isolated original HTML: every network request is fulfilled locally or blocked.
import fs from "node:fs"
import assert from "node:assert/strict"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const source = fs.readFileSync(
  process.env.CARE_PROTOTYPE || "el HTML de referencia de la CEO",
  "utf8",
)
const fonts = [...source.matchAll(/<link[^>]+href="(https:\/\/fonts.googleapis.com[^"]+)"/g)]
const manifest = [
  ["DM Sans", "dm-sans", [300, 400, 500]],
  ["Syne", "syne", [600, 700, 800]],
].flatMap(([family, file, weights]) =>
  weights.map((weight) => ({
    family,
    weight,
    file: `${file}-${weight}.ttf`,
    url: `http://127.0.0.1:3199/fonts/${file}-${weight}.ttf`,
  })),
)
const css = manifest
  .map(
    (f) =>
      `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:swap;src:url(${f.url}) format('truetype')}`,
  )
  .join("\n")
const out = "docs/cuidador/evidence/cu-05/reference"
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const report = []
try {
  for (const width of [320,390,1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" })
    let blocked = 0
    await context.addInitScript(() => {
      window.cu05Native = { recognition: 0, microphone: 0, speech: 0, websocket: 0 }
      class Recognition {
        start() { window.cu05Native.recognition++; this.timer = setTimeout(() => { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "Relato ficticio. No se realizó." }], { isFinal: true })] }); this.onend?.() }, 100) }
        stop() { clearTimeout(this.timer); this.onend?.() }
        abort() { this.stop() }
      }
      for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window,name,{ value:Recognition, configurable:false, writable:false })
      Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async()=>{window.cu05Native.microphone++;throw new DOMException("Isolated prototype", "NotAllowedError")},writable:false})
      Object.defineProperty(window,"speechSynthesis",{value:{speak(){window.cu05Native.speech++},cancel(){},pause(){},resume(){},getVoices(){return[]},addEventListener(){},removeEventListener(){}},writable:false})
      Object.defineProperty(window,"WebSocket",{value:class { constructor(){window.cu05Native.websocket++;throw Error("Blocked")} },writable:false})
      navigator.sendBeacon=()=>false
    })
    await context.route("**/*", async route => {
      const url=route.request().url()
      if(url==="http://127.0.0.1:3199/")return route.fulfill({contentType:"text/html",body:source})
      if(fonts.some(f=>f[1]===url))return route.fulfill({contentType:"text/css",body:css})
      const font=manifest.find(f=>f.url===url)
      if(font)return route.fulfill({contentType:"font/ttf",body:fs.readFileSync(`public/care/fonts/${font.file}`)})
      blocked++;return route.abort()
    })
    const page=await context.newPage()
    await page.goto("http://127.0.0.1:3199/")
    await page.evaluate(()=>{
      localStorage.clear();localStorage.setItem("bg_familiares",JSON.stringify(["Alex Prueba","Sol Prueba"]))
      localStorage.setItem("bg_perfil",JSON.stringify({cuidador:{nombre:"Camila Prueba"},familiares:{"Alex Prueba":{},"Sol Prueba":{}}}))
      localStorage.setItem("bg_familiar_activo","Alex Prueba");localStorage.setItem("bg_modo_carga","manual")
      go("inicio");renderBnavCirculos();document.getElementById("acc-indicaciones").classList.add("open");toggleForm("form-indicacion")
    })
    await page.locator("#fi-texto").fill("Media tableta, dos veces al día. No sé cuándo empezó.")
    await page.locator("#fi-checklist").uncheck()
    await page.locator("#fi-archivo").setInputFiles("docs/cuidador/evidence/cu-05/fixtures/clear.png")
    await page.locator("#form-indicacion").scrollIntoViewIfNeeded()
    await page.screenshot({path:`${out}/photo-${width}.png`})
    await page.evaluate(()=>{
      mailIndicacionesAbrir();mailIndExtraidas=[{id:"mi0",texto:"Media tableta, dos veces al día.",medico:"",fecha:"",sel:true},{id:"mi1",texto:"Caminar según indicación recibida.",medico:"",fecha:"",sel:true}];mailIndicacionesRenderRevision()
    })
    await page.screenshot({path:`${out}/review-${width}.png`})
    await page.evaluate(()=>{document.getElementById("mail-ind-overlay").remove();fsAbrir()})
    await page.locator("#form-sintoma").scrollIntoViewIfNeeded()
    await page.screenshot({path:`${out}/dictation-form-${width}.png`})
    await page.evaluate(()=>iniciarDictado({btn:document.getElementById("fs-voz-btn"),wrap:document.getElementById("fs-voz-wrap"),requierePlanIA:false,onTranscript:text=>{document.getElementById("fs-voz-wrap").textContent=text}}))
    await page.waitForTimeout(200)
    await page.screenshot({path:`${out}/dictation-result-${width}.png`})
    const native=await page.evaluate(()=>window.cu05Native)
    assert.equal(native.recognition,1);assert.equal(native.microphone,0);assert.equal(native.speech,0)
    const verifier=await page.evaluate(()=>agenteVerificarInterpretacion("Texto ficticio",{dato:"prueba"}))
    await page.evaluate(()=>{go("diario");dNueva()})
    await page.screenshot({path:`${out}/news-${width}.png`})
    report.push({width,blocked,native,verifierFailureResult:verifier,outputSpeechImplemented:/speechSynthesis/.test(source),provider:"blocked",recognition:"controlled double",photoExtraction:false,review:"injected draft, original renderer"})
    await context.close()
  }
} finally {await browser.close()}
fs.writeFileSync(`${out}/results.json`,JSON.stringify({executable:"/usr/bin/chromium",browser:browser.version(),report},null,2)+"\n")
console.log("PASS isolated CU05 reference, native speech/media blocked before original scripts, 320/390/1440")
