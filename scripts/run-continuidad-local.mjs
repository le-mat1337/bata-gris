// Servidor/build exclusivo para Supabase descartable. No lee credenciales de IA.
import fs from 'node:fs'
import { spawn } from 'node:child_process'
const settings = JSON.parse(fs.readFileSync('/tmp/continuidad-status.json', 'utf8'))
if (settings.API_URL !== 'http://127.0.0.1:55421') throw new Error('Se requiere Supabase descartable en 55421')
const mode = process.argv[2] || 'start'
if (!['build', 'start'].includes(mode)) throw new Error('Usar build o start')
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', mode, ...(mode === 'start' ? ['--port', '3110'] : [])], {
  stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: settings.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: settings.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: settings.SERVICE_ROLE_KEY, OPENAI_API_KEY: '', WHO_ICD_CLIENT_ID: '', WHO_ICD_CLIENT_SECRET: '', CLINICAL_VERIFICATION_SECRET: '', CLINICAL_MAIL_MODE: '' },
})
child.on('exit', code => { process.exitCode = code ?? 1 })
