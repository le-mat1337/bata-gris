// Destructive ONLY to the explicitly isolated batagris-continuidad local project.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fixture} from './fixtures/ux04b.mjs'
import {load} from './lib/load-ts.mjs'
const root='/tmp/batagris-continuidad',baseline='/tmp/batagris-continuidad-baseline'
const config=fs.readFileSync(root+'/supabase/config.toml','utf8')
assert.match(config,/project_id = "batagris-continuidad"/);assert.match(config,/port = 55422/)
const settings=JSON.parse(fs.readFileSync('/tmp/continuidad-status.json'));assert.equal(settings.API_URL,'http://127.0.0.1:55421')
fs.mkdirSync(baseline+'/supabase/migrations',{recursive:true});fs.writeFileSync(baseline+'/supabase/config.toml',config);fs.writeFileSync(baseline+'/supabase/seed.sql','-- Empty disposable fixture baseline\n')
const names=fs.readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort()
for(const n of names){fs.copyFileSync('supabase/migrations/'+n,root+'/supabase/migrations/'+n);if(n<'202609230000')fs.copyFileSync('supabase/migrations/'+n,baseline+'/supabase/migrations/'+n)}
execFileSync('supabase',['db','reset','--local','--workdir',baseline],{stdio:'inherit',timeout:600000})
const connection='postgresql://postgres:postgres@127.0.0.1:55422/postgres'
const psql=sql=>execFileSync('psql',[connection,'-v','ON_ERROR_STOP=1','-At','-c',sql],{encoding:'utf8'})
const {buildSectionOriginals,SECTION_LABELS}=load('lib/schemas/clinical-validation.ts')
const signed={sourceAiMetadata:fixture.metadata,sections:Object.entries(buildSectionOriginals(fixture)).map(([sectionKey,original])=>({sectionKey,label:SECTION_LABELS[sectionKey],action:'accepted',original,final:original})),validationVersion:'clinical-validation.v1',validatedByDoctorAt:'2026-09-01T12:00:00Z'}
const q=v=>`'${JSON.stringify(v).replaceAll("'","''")}'::jsonb`
psql(`insert into auth.users(id,email) values('23ff0000-0000-4000-8000-000000000001','historico-ficticio@example.test');insert into public.doctors(id,email,name,license_number) values('23ff0000-0000-4000-8000-000000000001','historico-ficticio@example.test','Histórico ficticio','FICTICIO');insert into public.consultations(id,doctor_id,status,ai_output,doctor_validated_output,validated_at) values('23ff0000-0000-4000-8000-000000000002','23ff0000-0000-4000-8000-000000000001','validated',${q(fixture)},${q(signed)},'2026-09-01T12:00:00Z');`)
const read="select jsonb_build_object('ai',ai_output,'signed',doctor_validated_output,'date',validated_at)::text from public.consultations where id='23ff0000-0000-4000-8000-000000000002'"
const before=psql(read)
execFileSync('supabase',['migration','up','--local','--workdir',root],{stdio:'inherit',timeout:600000})
assert.equal(psql(read),before)
assert.equal(psql('select count(*) from public.clinical_results').trim(),'0')
assert.equal(psql('select enabled from public.clinical_result_activation').trim(),'f')
assert.equal(psql('select simulation_enabled from public.clinical_runtime').trim(),'f')
console.log('OK: actualización desde checkout base; histórico v1 idéntico, sin proyección inferida, activación y correo deshabilitados')
