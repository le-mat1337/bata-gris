import fs from 'node:fs'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { localTestSettings } from './lib/local-test-settings.mjs'
process.env.QA_ISOLATED = '1'
const s = localTestSettings()
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {auth:{persistSession:false}})
const email = `qa-mcp-${Date.now()}@example.test`, password = randomBytes(24).toString('base64url')
const {data,error} = await admin.auth.admin.createUser({email,password,email_confirm:true})
assert.ifError(error)
assert.ifError((await admin.from('doctors').insert({id:data.user.id,email,name:'Profesional ficticio QA MCP',license_number:'QA-FICTICIA'})).error)
fs.writeFileSync('/tmp/qa-mcp-login.json',JSON.stringify({email,password,doctorId:data.user.id}),{mode:0o600})
fs.writeFileSync('docs/ux/evidence/qa-integral-2026-09-23/local/mcp-fixtures.json',JSON.stringify({doctorId:data.user.id,purpose:'recorridos Playwright MCP ficticios'},null,2)+'\n')
console.log('Fixture MCP creada; credenciales únicamente en archivo privado temporal.')
