// Explicit local harness only. Every external fetch is blocked, including real push.
import assert from "node:assert/strict"
assert.equal(process.env.CARE_PUSH_TEST_MODE,"1")
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,"http://127.0.0.1:55321")
const native=globalThis.fetch
globalThis.fetch=async(input,init)=>{
 const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url)
 if(process.env.CARE_PUSH_FIXTURE_CONTAINER==="1" && url.hostname==="127.0.0.1" && url.port==="55321"){url.hostname="supabase_kong_batagris";url.port="8000";return native(url,init)}
 if(["127.0.0.1","localhost"].includes(url.hostname))return native(input,init)
 if(url.protocol==="https:"&&["fcm.googleapis.com","updates.push.services.mozilla.com"].includes(url.hostname)){
  // Drop URL and VAPID credentials; encrypted body/TTL/topic only reach the local sink.
  return native("http://127.0.0.1:3136/push",{...init,headers:{"content-type":"application/octet-stream",ttl:String(init?.headers?.TTL||init?.headers?.ttl||0),topic:String(init?.headers?.Topic||init?.headers?.topic||"")}})
 }
 throw Error("External network blocked by CU06 local harness")
}
