// Produces SQL for the disposable instance; all test data rolls back.
import fs from 'node:fs'
import { fixture } from './fixtures/ux04b.mjs'
import { load } from './lib/load-ts.mjs'
const { emptyMedicalResult } = load('lib/schemas/medical-result.ts')
const { REQUIRED_SECTION_KEYS, SECTION_LABELS, buildSectionOriginals } = load('lib/schemas/clinical-validation.ts')
const { packReview } = load('lib/consultations/partial-review.ts')
const result = { ...emptyMedicalResult(), triage: { origen: 'medico', nivel: 'bajo', fundamento: 'Fixture ficticio' } }
result.diagnosticos = [' Diagnóstico ficticio A ', 'diagnóstico  ficticio A', 'Diagnóstico ficticio B', 'Provisional ficticio', 'Descartado ficticio'].map((descripcion,i) => ({ id: `23000000-0000-4000-8000-00000000001${i}`, descripcion, estado: i === 3 ? 'provisional' : i === 4 ? 'descartado' : 'confirmado', codificacion: null }))
result.diagnosticos.push(...['CIE-10','CIE-11-MMS'].map((sistema,i)=>({id:`23000000-0000-4000-8000-00000000002${i}`,descripcion:'Texto manual idéntico',estado:'confirmado',codificacion:{sistema,codigo:'Z00',descripcion:'Manual ficticio',version:i?'2026-01':'2019',entidad:null,estado:'no_verificado'}})))
const states = Object.fromEntries(REQUIRED_SECTION_KEYS.map(k => [k, { action: 'accepted', editedText: '', note: '' }]))
const partial = packReview(fixture,states,'',result), originals = buildSectionOriginals(fixture)
const output = { sourceAiMetadata: fixture.metadata, sections: REQUIRED_SECTION_KEYS.map(sectionKey => ({ sectionKey, label: SECTION_LABELS[sectionKey], action: 'accepted', original: originals[sectionKey], final: originals[sectionKey] })), validationVersion: 'clinical-validation.v2', validatedByDoctorAt: new Date().toISOString(), medicalResult: result }
const literal = v => "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb"
const sql = `begin;
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'Fallo: %',label; end if; end $$;
insert into auth.users(id,email) values ('23000000-0000-4000-8000-000000000001','continuidad-a@example.test'),('23000000-0000-4000-8000-000000000002','continuidad-b@example.test');
insert into public.doctors(id,name,email,license_number) values ('23000000-0000-4000-8000-000000000001','Ficticio A','continuidad-a@example.test','FICTICIO'),('23000000-0000-4000-8000-000000000002','Ficticio B','continuidad-b@example.test','FICTICIO');
insert into public.consultations(id,doctor_id,status,created_at,ai_output) values ('23000000-0000-4000-8000-000000000003','23000000-0000-4000-8000-000000000001','ai_generated','2026-09-10T12:00:00Z',${literal(fixture)});
select pg_temp.check(not public.clinical_result_available(),'v2 desactivada por defecto');
select pg_temp.check(public.clinical_result_valid(${literal(result)},false),'contrato médico válido');
select pg_temp.check(not public.clinical_result_valid(${literal({...result, extra:true})},false),'contrato médico cerrado');
update public.ux04b_activation set enabled=true;
update public.clinical_result_activation set enabled=true;
set local request.jwt.claim.sub='23000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ declare a jsonb; b jsonb; token jsonb; id uuid := '23000000-0000-4000-8000-000000000003'; output jsonb := ${literal(output)}; begin
 begin insert into public.consultations(doctor_id,status,doctor_validated_output) values(auth.uid(),'validated',output); raise exception 'BYPASS INSERT'; exception when raise_exception then if sqlerrm='BYPASS INSERT' then raise; end if; end;
 a:=public.ux04b_review(id);
 a:=public.ux04b_review(id,jsonb_build_object('kind','create','operationId',gen_random_uuid(),'previousGeneration',null,'originalRef',a->>'originalRef','content',${literal(partial)}));
 perform pg_temp.check(a->>'status'='200','crear parcial v2');
 token:=jsonb_build_object('generation',a->>'generation','version',a->'version','originalRef',a->>'originalRef');
 b:=public.ux04b_validate(id,token,jsonb_set(output,'{medicalResult,triage,nivel}','"emergencia"'));
 perform pg_temp.check(b->>'status'='400','rechazar resultado distinto del parcial');
 perform pg_temp.check((select count(*) from public.clinical_results)=0,'sin proyección tras rechazo');
 b:=public.ux04b_validate(id,token,output);
 perform pg_temp.check(b->>'status'='200','firma v2');
 perform pg_temp.check((select count(*) from public.clinical_results)=1,'proyección atómica');
 perform pg_temp.check((select count(*) from public.partial_reviews)=0,'parcial eliminado');
 perform pg_temp.check(public.ux04b_validate(id,token,output)->>'status'='409','doble firma rechazada');
 begin update public.consultations set doctor_validated_output='{}' where consultations.id='23000000-0000-4000-8000-000000000003'; raise exception 'Inmutabilidad falló'; exception when raise_exception then if sqlerrm='Inmutabilidad falló' then raise; end if; end;
 end $$;
set local request.jwt.claim.sub='23000000-0000-4000-8000-000000000002';
select pg_temp.check((select count(*) from public.clinical_results)=0,'RLS segundo médico');
select pg_temp.check((public.clinical_population('2020-01-01','2030-01-01')->>'consultations')::int=0,'agregados aislados');
reset role;
-- Fixtures >500, history before the period and exclusive boundary.
insert into public.patients(id,doctor_id,birth_date,gender) values('23000000-0000-4000-8000-000000000004','23000000-0000-4000-8000-000000000001','2000-01-01','female');
insert into public.consultations(doctor_id,patient_id,status,created_at) values
 ('23000000-0000-4000-8000-000000000001','23000000-0000-4000-8000-000000000004','validated','2026-08-01T03:00:00Z'),
 ('23000000-0000-4000-8000-000000000001','23000000-0000-4000-8000-000000000004','validated','2026-09-01T03:00:00Z'),
 ('23000000-0000-4000-8000-000000000001','23000000-0000-4000-8000-000000000004','validated','2026-10-01T03:00:00Z');
insert into public.consultations(doctor_id,status,created_at) select '23000000-0000-4000-8000-000000000001','validated','2026-09-15T03:00:00Z' from generate_series(1,501);
set local request.jwt.claim.sub='23000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ declare p jsonb; begin
 p:=public.clinical_population('2026-09-01','2026-10-01');
 perform pg_temp.check((p->>'consultations')::int=503,'más de 500 sin truncar');
 perform pg_temp.check(p->>'patients'='1' and p->>'first'='0' and p->>'returning'='1','historia previa y fin exclusivo');
 perform pg_temp.check((p->>'anonymous')::int=502,'anónimos separados');
 perform pg_temp.check(jsonb_array_length(p->'diagnoses')=5,'descartados excluidos, duplicados normalizados y sistemas manuales separados');
 perform pg_temp.check(not exists(select 1 from jsonb_array_elements(p->'diagnoses') x where (x->>'count')::int<>1),'cada diagnóstico una vez por consulta');
 perform pg_temp.check((select count(*) from jsonb_array_elements(p->'diagnoses') d where d->>'label' like '[no_verificado / %')=2,'no fusionar sistemas no verificados');
 perform pg_temp.check(p->'gender' @> '[{"label":"female","count":1}]'::jsonb,'una observación demográfica');
 perform pg_temp.check(p->'triage' @> '[{"label":"sin_clasificacion","count":502}]'::jsonb,'históricos sin triage final');
 end $$;
do $$ declare p jsonb; begin
 p:=public.clinical_population('2026-09-10','2026-09-11');
 perform pg_temp.check((p->>'consultations')::int=1,'denominador de una consulta');
 perform pg_temp.check((select sum((d->>'count')::int) from jsonb_array_elements(p->'diagnoses') d where d->>'state'='confirmado')=4,'múltiples diagnósticos superan cien por ciento');
end $$;
reset role;
insert into public.patients(id,doctor_id,age,gender) values('23000000-0000-4000-8000-000000000005','23000000-0000-4000-8000-000000000001',35,'unknown');
insert into public.consultations(doctor_id,patient_id,status,created_at) values
('23000000-0000-4000-8000-000000000001','23000000-0000-4000-8000-000000000005','validated','2026-10-02T12:00:00Z'),
('23000000-0000-4000-8000-000000000001','23000000-0000-4000-8000-000000000005','validated','2026-10-03T12:00:00Z');
set local role authenticated;
do $$ declare p jsonb; begin
 p:=public.clinical_population('2026-10-02','2026-10-04');
 perform pg_temp.check(p->>'consultations'='2' and p->>'patients'='1' and p->>'first'='1' and p->>'returning'='1','primera/reconsulta y paciente único');
 perform pg_temp.check(p->'age'='[{"label":"Desconocida","count":1}]'::jsonb,'edad legacy sin referencia desconocida');
 perform pg_temp.check(p->'gender'='[{"label":"unknown","count":1}]'::jsonb,'género faltante');
end $$;
reset role;
rollback;
`
fs.writeFileSync('/tmp/continuidad-v2.sql',sql)
