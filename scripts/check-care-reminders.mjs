// No real push service, credentials or accounts. Pure contracts, encryption and SW events.
import fs from "node:fs"
import assert from "node:assert/strict"
import vm from "node:vm"
import {randomUUID,randomBytes,createECDH} from "node:crypto"
import webpush from "web-push"
import ece from "http_ece"
import {load} from "./lib/load-ts.mjs"
const r=load("lib/care/reminders.ts"),d=load("lib/care/reminder-dispatch.ts"),c=load("lib/care/contracts.ts")
const results=[],pass=name=>{results.push(name);console.log("PASS",name)}
for(const url of ["https://fcm.googleapis.com/fcm/send/fictional","https://updates.push.services.mozilla.com/wpush/v2/fictional","https://web.push.apple.com/fictional","https://jmt17.google.com/fcm/send/fict:APA91b_fictional","https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2bFict%2fional%3d"])assert(r.allowedPushEndpoint(url),url)
for(const url of ["http://127.0.0.1:3136/push","https://169.254.169.254/latest","https://fcm.googleapis.com.evil.test/fcm/send/x","https://fcm.googleapis.com:8443/fcm/send/x","https://x@fcm.googleapis.com/fcm/send/x","https://fcm.googleapis.com/fcm/send/x?redirect=1","https://[::1]/push","https://evil.google.com/fcm/send/x","https://jmt17.google.com.evil.test/fcm/send/x","https://jmt17.google.com/fcm/send/x?redirect=1","https://notify.windows.com/w/?token=x","https://wns2.notify.windows.com.evil.test/w/?token=x","https://wns2.notify.windows.com/w/?token=x&redirect=http://localhost","https://wns2.notify.windows.com/other/?token=x","https://wns2.notify.windows.com/w/"])assert(!r.allowedPushEndpoint(url),url)
const id=randomUUID(),command={action:"account",operationId:id,enabled:true,expectedVersion:0}
assert(r.reminderCommandSchema.safeParse(command).success)
for(const extra of [{actor:id},{now:"2099-01-01"},{payload:{body:"health"}},{expectedVersion:-1}])assert(!r.reminderCommandSchema.safeParse({...command,...extra}).success)
assert.equal(c.careLoginReturn(`/cuidado/avisos/${id}`),`/cuidado/avisos/${id}`)
for(const path of ["https://evil.test","//evil.test",`/cuidado/avisos/${id}?next=https://evil.test`,`/cuidado/avisos/${id}/../x`,"/cuidado/%61visos/"+id])assert.equal(c.careLoginReturn(path),null)
pass("Strict commands, endpoint allowlist and exact internal login returns")
const keys={...webpush.generateVAPIDKeys(),subject:"mailto:cu06@example.invalid"},receiver=createECDH("prime256v1");receiver.generateKeys()
const subscription={endpoint:"https://fcm.googleapis.com/fcm/send/fictitious",keys:{p256dh:receiver.getPublicKey().toString("base64url"),auth:randomBytes(16).toString("base64url")}}
const work={id,deviceId:randomUUID(),expiresAt:new Date(Date.now()+900000).toISOString(),ttl:899,locale:"es-AR",subscription}
const statuses=[[201,"accepted"],[429,"temporary"],[503,"temporary"],[400,"rejected"],[401,"rejected"],[403,"rejected"],[404,"gone"],[410,"gone"],[200,"invalid_response"],[302,"invalid_response"]]
for(const [status,wanted] of statuses)assert.equal(await d.dispatchReminder(work,keys,async(url,opts)=>{
 assert.equal(opts.redirect,"error");assert.equal(url,subscription.endpoint)
 const body=JSON.parse(ece.decrypt(Buffer.from(opts.body),{version:"aes128gcm",privateKey:receiver,authSecret:subscription.keys.auth}).toString())
 assert.deepEqual(Object.keys(body).sort(),["device","expires","id","locale","v"])
 assert.equal(body.id,id);assert.equal(opts.headers.Topic,id.replaceAll("-",""))
 return new Response("must never be logged",{status})
}),wanted)
assert.equal(await d.dispatchReminder(work,keys,async()=>{throw Error("Provider response lost with secret content")}),"network_unknown")
let called=false;assert.equal(await d.dispatchReminder({...work,subscription:{...subscription,endpoint:"http://127.0.0.1:3136/push"}},keys,async()=>{called=true}),"rejected");assert(!called)
pass("Real VAPID/aes128gcm encryption, minimal payload, TTL/topic, HTTP classification and uncertainty")
const listeners={},memory=new Map(),shown=[],opened=[]
const indexedDB={open:()=>{const req={};setTimeout(()=>{req.result={createObjectStore(){},close(){},transaction:()=>{
 const tx={objectStore:()=>({get:key=>{const op={result:memory.get(key)};setTimeout(()=>tx.oncomplete?.(),0);return op},put:(value,key)=>{memory.set(key,value);setTimeout(()=>tx.oncomplete?.(),0);return {result:key}}})};return tx
 }};req.onsuccess()},0);return req}}
const self={location:{origin:"https://app.example.invalid"},addEventListener:(name,handler)=>listeners[name]=handler,skipWaiting(){},clients:{claim:async()=>{},openWindow:async url=>opened.push(url)},registration:{showNotification:async(title,options)=>shown.push({title,options}),getNotifications:async()=>[]}}
vm.runInNewContext(fs.readFileSync("public/care-sw.js","utf8"),{self,indexedDB,URL,Date,Number,Promise,Error})
async function event(name,value){let pending;listeners[name]({...value,waitUntil:p=>pending=p});await pending}
await event("message",{source:{url:"https://app.example.invalid/cuidado"},data:{type:"care-device",id:work.deviceId},ports:[{postMessage(){}}]})
const payload={v:1,id,device:work.deviceId,expires:work.expiresAt,locale:"es-AR"}
await event("push",{data:{json:()=>payload}});assert.equal(shown.length,1);assert.match(shown[0].options.body,/Tenés un recordatorio/)
assert.deepEqual(Object.keys(shown[0].options.data),["id"])
await event("push",{data:{json:()=>({...payload,device:randomUUID()})}});assert.equal(shown.length,1)
await event("push",{data:{json:()=>({...payload,expires:"2000-01-01"})}});assert.equal(shown.length,1)
await event("notificationclick",{notification:{data:{id},close(){}}});assert.equal(opened[0],`/cuidado/avisos/${id}`)
await event("notificationclick",{notification:{data:{id:"https://evil.test"},close(){}}});assert.equal(opened.length,1)
await event("message",{source:{url:"https://app.example.invalid/logout"},data:{type:"care-device",id:null},ports:[{postMessage(){}}]})
await event("push",{data:{json:()=>payload}});assert.equal(shown.length,1)
assert(!listeners.fetch&&!listeners.notificationclose)
pass("Simulated SW push/presentation/open: expired and previous-account messages suppressed; no fetch cache or result mutation")
// ADR-042: el texto sale de careReminders con la variante vos/tú (solo en español) o en inglés.
const {translator}=load("lib/i18n/translator.ts"),es=translator("es-AR","careReminders"),en=translator("en-US","careReminders")
for(const locale of ["es-MX","es-ES"])assert.match(r.reminderCopy("guide",locale,es),/Elige.*quieres/)
assert.match(r.reminderCopy("guide","es-AR",es),/Elegí.*querés/)
assert.match(r.reminderCopy("guide","en-US",en),/^Choose which devices/)
assert.equal(r.reminderCopy("guide","es-MX",en),r.reminderCopy("guide","en-US",en))
assert(!r.REMINDER_STATES.some(v=>/entregado|leído|mostrado/i.test(es(`states.${v}`))||/delivered|read|shown|seen/i.test(en(`states.${v}`))))
assert(r.REMINDER_REASONS.every(v=>es.has(`reasons.${v}`)&&en.has(`reasons.${v}`)))
pass("Locale uses existing preference; technical states never claim delivery or reading")
const out=process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-06/unit"
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(`${out}/results.json`,JSON.stringify({results,real:["VAPID encryption/decryption","contracts"],simulated:["HTTP provider responses","push events","notification presentation"],external:false},null,2)+"\n")
