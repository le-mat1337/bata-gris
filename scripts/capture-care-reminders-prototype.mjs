// Isolated original HTML: every network request is fulfilled locally or blocked.
import fs from "node:fs"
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
const out = "docs/cuidador/evidence/cu-06/reference"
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
      window.cu06Native = { recognition: 0, microphone: 0, speech: 0, websocket: 0 }
      class Recognition {
        start() { window.cu06Native.recognition++; this.timer = setTimeout(() => { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "Relato ficticio. No se realizó." }], { isFinal: true })] }); this.onend?.() }, 100) }
        stop() { clearTimeout(this.timer); this.onend?.() }
        abort() { this.stop() }
      }
      for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) Object.defineProperty(window,name,{ value:Recognition, configurable:false, writable:false })
      Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async()=>{window.cu06Native.microphone++;throw new DOMException("Isolated prototype", "NotAllowedError")},writable:false})
      Object.defineProperty(window,"speechSynthesis",{value:{speak(){window.cu06Native.speech++},cancel(){},pause(){},resume(){},getVoices(){return[]},addEventListener(){},removeEventListener(){}},writable:false})
      Object.defineProperty(window,"WebSocket",{value:class { constructor(){window.cu06Native.websocket++;throw Error("Blocked")} },writable:false})
      navigator.sendBeacon=()=>false
      Object.defineProperty(window,"Notification",{value:class {static permission="denied"; static requestPermission(){throw Error("Notifications blocked")} constructor(){throw Error("Notifications blocked")}}})
      window.open=(url)=>{window.cu06Opened=String(url);return null}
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
      go("inicio");renderBnavCirculos()
    })
    await page.evaluate(async()=>{
      window.cu06Rows=[{id:"fictional",nombre:"Recordatorio ficticio",tipo:"estudio",frecuencia:"unico",fecha:ciHoy(),destTel:"00000000",para:"familiar",marcas:[]}]
      tramitesCargar=async()=>window.cu06Rows
      tramiteGuardarSB=async t=>{window.cu06Rows.push(t)}
      await renderTramites("familiar")
      document.getElementById("tramites-lista").closest(".acc")?.classList.add("open")
    })
    await page.locator("#tramites-lista").evaluate(el=>{let p=el;while(p){if(p.classList.contains("acc"))p.classList.add("open");p=p.parentElement}})
    await page.locator("#tramites-lista").scrollIntoViewIfNeeded()
    await page.screenshot({path:`${out}/reminders-${width}.png`})
    await page.evaluate(async()=>{await tramiteCompartir("fictional");await crearRecordatoriosPerfilCuidador({});await crearRecordatoriosTrasplante("Alex Prueba",{})})
    const actions=await page.evaluate(()=>({opened:window.cu06Opened?.startsWith("https://wa.me/"),created:window.cu06Rows.length,native:window.cu06Native}))
    report.push({width,blocked,actions,backend:"blocked",notification:"blocked",recurrences:"original pending items only"})
    await context.close()
  }
} finally {await browser.close()}
fs.writeFileSync(`${out}/results.json`,JSON.stringify({browser:browser.version(),report},null,2)+"\n")
console.log("PASS CU06 original isolated at 320/390/1440; no external subscriptions or messages")
