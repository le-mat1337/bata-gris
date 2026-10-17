import http from "node:http"
import fs from "node:fs"
import ece from "http_ece"
import {createECDH} from "node:crypto"
const config=JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8"))
const receiver=createECDH("prime256v1");receiver.setPrivateKey(Buffer.from(config.receiverPrivate,"base64url"))
const messages=[]
http.createServer(async(req,res)=>{
 if(req.method==="GET"&&req.url==="/messages"){res.setHeader("Content-Type","application/json");res.end(JSON.stringify(messages));return}
 if(req.method!=="POST"||req.url!=="/push"){res.writeHead(404).end();return}
 const chunks=[];for await(const part of req){chunks.push(part);if(Buffer.concat(chunks).length>8192){res.writeHead(413).end();return}}
 let payload
 try{payload=JSON.parse(ece.decrypt(Buffer.concat(chunks),{version:"aes128gcm",privateKey:receiver,authSecret:config.subscription.keys.auth}).toString())}
 catch{res.writeHead(400).end();return}
 const scenario=JSON.parse(fs.readFileSync("/tmp/cu06-push-scenario.json","utf8"))
 messages.push({payload,ttl:req.headers.ttl,topic:req.headers.topic,at:new Date().toISOString(),scenario:scenario.kind||"accepted"})
 if(scenario.kind==="lost"){res.destroy();return}
 if(scenario.kind==="timeout"){setTimeout(()=>res.writeHead(201).end(),6500);return}
 if(scenario.delay)await new Promise(r=>setTimeout(r,scenario.delay))
 res.writeHead(scenario.status||201).end()
}).listen(3136,process.env.CARE_PUSH_FIXTURE_CONTAINER==="1"?"0.0.0.0":"127.0.0.1",()=>console.log("CU06 encrypted HTTP fixture; isolated local test network; no external delivery"))
