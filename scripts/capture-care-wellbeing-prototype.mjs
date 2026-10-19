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
const out = "docs/cuidador/evidence/cu-09/reference"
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
      window.open=()=>null;
      Object.defineProperty(window,"Notification",{value:class {static permission="denied";static requestPermission(){return Promise.resolve("denied")}},writable:false});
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
    await page.evaluate(async()=>{
      localStorage.clear();localStorage.setItem("bg_perfil",JSON.stringify({cuidador:{nombre:"Sol Ficticia"}}));localStorage.setItem("bg_modo_carga","manual");localStorage.setItem("bg_familiar_activo","__yo__");localStorage.setItem("bg_gustos",JSON.stringify(["📚 leer","🚶 caminar"]));
      circuloId=()=>null;circuloAsegurar=async()=>null;iaDisponible=()=>false;
      go("bienestar");await ciInit();
    });
    await page.screenshot({path:`${out}/empty-${width}.png`,fullPage:true});
    await page.locator('#ci-form .opt').filter({hasText:/^regular$/}).click();
    await page.locator('#ci-form .opt').filter({hasText:/^triste$/}).click();
    await page.locator('#ci-form .opt').filter({hasText:/^✅ sí$/}).click();
    await page.locator('#ci-actividad-opts .opt').filter({hasText:'leer'}).click();
    await page.locator('#ci-form .opt').filter({hasText:/^un poco$/}).click();
    await page.locator('#ci-form').scrollIntoViewIfNeeded();
    await page.screenshot({path:`${out}/form-${width}.png`});
    await page.locator('#ci-form .btn.b-grad').click();
    await page.locator('#ci-ok').waitFor({state:'visible'});
    await page.screenshot({path:`${out}/saved-${width}.png`});
    await page.evaluate(()=>ciEditar());
    await page.screenshot({path:`${out}/edit-${width}.png`});
    await page.evaluate(async()=>{
      const day=ciHoy(); const hist=[0,2,12].map(n=>{let d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return {fecha:d.toISOString().slice(0,10),sueno:'regular',animo:'bien',momento:'✅ sí',agotamiento:'un poco',actividad:'📚 leer'}}).reverse();
      localStorage.setItem('bg_checkins',JSON.stringify(hist));await ciInit();
    });
    await page.locator('#ci-historial').scrollIntoViewIfNeeded();
    await page.screenshot({path:`${out}/history-${width}.png`});
    await page.evaluate(()=>{go('inicio');document.getElementById('acc-anotaciones').classList.add('open');faAbrir();});
    await page.locator('#fa-texto').fill('Anotación personal ficticia CU09');
    await page.locator('#form-anotacion').scrollIntoViewIfNeeded();
    await page.screenshot({path:`${out}/note-${width}.png`});
    report.push({width,blocked,network:"blocked",data:"fictional injected local data",reference:"original dynamic renderers",externalAcceptance:false});
    await context.close()
  }
} finally {await browser.close()}
fs.writeFileSync(`${out}/results.json`,JSON.stringify({executable:"/usr/bin/chromium",browser:browser.version(),report},null,2)+"\n")
console.log("PASS isolated CU09 reference, native speech/media blocked before original scripts, 320/390/1440")
