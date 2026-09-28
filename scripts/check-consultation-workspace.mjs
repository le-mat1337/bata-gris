import assert from "node:assert/strict"
import fs from "node:fs"
import { load } from "./lib/load-ts.mjs"
import { fixture } from "./fixtures/ux04b.mjs"
const { emptyCarePlan, carePlanComplete } = load("lib/schemas/care-plan.ts")
const { emptyMedicalResult } = load("lib/schemas/medical-result.ts")
const { REQUIRED_SECTION_KEYS, SECTION_LABELS, buildSectionOriginals, clinicalValidationSchema } = load(
  "lib/schemas/clinical-validation.ts",
)
const { packReview, unpackReview } = load("lib/consultations/partial-review.ts")
const { reviewRequest, isResolved } = load("lib/consultations/review.ts")
const { SPECIALTIES } = load("lib/consultations/specialties.ts")
const states = Object.fromEntries(
  REQUIRED_SECTION_KEYS.map((k) => [k, { action: "accepted", editedText: "", note: "" }]),
)
const result = {
  ...emptyMedicalResult(),
  triage: { origen: "sin_clasificacion", fundamento: "Sin clasificación en este caso ficticio" },
  carePlan: emptyCarePlan(),
}
assert.equal(carePlanComplete(result.carePlan), false)
assert.equal(reviewRequest(fixture, states, "", result), null)
assert.deepEqual(
  unpackReview(packReview(fixture, states, "", result), {}).medicalResult.carePlan,
  result.carePlan,
)
assert.equal(isResolved({ action: "edited", editedText: " ", note: "" }), false)
assert.equal(isResolved({ action: "rejected", editedText: "", note: " " }), false)
result.carePlan = {
  followUpRequired: true,
  followUpDate: "2026-12-30",
  referralDecision: "accepted",
  referralSpecialty: SPECIALTIES[0],
  referralNote: "Valoración ficticia.",
}
result.seguimiento = { estado: "informado", valor: "Control ficticio." }
assert(reviewRequest(fixture, states, "", result))
for (const patch of [
  { followUpRequired: null },
  { followUpDate: "2026-02-30" },
  { referralDecision: "pending" },
  { referralSpecialty: "Inventada" },
  { referralNote: "" },
])
  assert.equal(carePlanComplete({ ...result.carePlan, ...patch }), false)
assert.equal(
  carePlanComplete({ ...result.carePlan, followUpRequired: false, referralDecision: "dismissed" }),
  true,
)
const originals = buildSectionOriginals(fixture)
const output = {
  sourceAiMetadata: fixture.metadata,
  sections: REQUIRED_SECTION_KEYS.map((sectionKey) => ({
    sectionKey,
    label: SECTION_LABELS[sectionKey],
    action: "accepted",
    original: originals[sectionKey],
    final: originals[sectionKey],
  })),
  validationVersion: "clinical-validation.v2",
  validatedByDoctorAt: new Date().toISOString(),
  medicalResult: result,
}
assert(clinicalValidationSchema.safeParse(output).success)
const q = (v) => "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb"
const sql = `begin;
create function pg_temp.check(ok boolean,label text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'Fallo: %',label; end if; end $$;
insert into auth.users(id,email) values('26000000-0000-4000-8000-000000000001','workspace-test@example.test'),('26000000-0000-4000-8000-000000000002','workspace-other@example.test');
insert into public.doctors(id,name,email,license_number) values('26000000-0000-4000-8000-000000000001','Ficticio','workspace-test@example.test','TEST'),('26000000-0000-4000-8000-000000000002','Ajeno','workspace-other@example.test','TEST');
insert into public.patients(id,doctor_id,full_name) values('26000000-0000-4000-8000-000000000003','26000000-0000-4000-8000-000000000001','Paciente ficticio');
update public.clinical_result_activation set enabled=true;
update public.ux04b_activation set enabled=true;
set local request.jwt.claim.sub='26000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.check(public.consultation_start('26000000-0000-4000-8000-000000000004','26000000-0000-4000-8000-000000000003')->>'status'='200','inicio autorizado');
select pg_temp.check(public.consultation_start('26000000-0000-4000-8000-000000000004','26000000-0000-4000-8000-000000000003')->>'status'='200','reintento mismo ID');
select pg_temp.check((select count(*) from public.consultations where id='26000000-0000-4000-8000-000000000004')=1,'sin duplicado');
select pg_temp.check((select count(*) from public.audit_logs where consultation_id='26000000-0000-4000-8000-000000000004' and action='consultation_created')=1,'auditoría única');
select pg_temp.check(public.consultation_start('26000000-0000-4000-8000-000000000004',null)->>'status'='409','no cambiar identidad del intento');
set local request.jwt.claim.sub='26000000-0000-4000-8000-000000000002';
select pg_temp.check(public.consultation_start('26000000-0000-4000-8000-000000000005','26000000-0000-4000-8000-000000000003')->>'status'='404','paciente ajeno');
select pg_temp.check(public.consultation_start('26000000-0000-4000-8000-000000000004',null)->>'status'='409','intento ajeno');
reset role;
update public.consultations set status='summarized',clinical_summary='Resumen ficticio completo para análisis',summary_confirmed_at='2026-09-26T12:00:00Z' where id='26000000-0000-4000-8000-000000000004';
set local request.jwt.claim.sub='26000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ declare a jsonb; begin
 a:=public.consultation_analysis_claim('26000000-0000-4000-8000-000000000004','2026-09-26T12:00:00Z',null);
 perform pg_temp.check(a->>'status'='200','reserva generación');
 perform pg_temp.check(public.consultation_analysis_claim('26000000-0000-4000-8000-000000000004','2026-09-26T12:00:00Z',null)->>'code'='ANALYSIS_IN_PROGRESS','generación concurrente bloqueada');
 begin update public.consultations set summary_confirmed_at=clock_timestamp() where id='26000000-0000-4000-8000-000000000004'; raise exception 'EDIT_FAILED'; exception when raise_exception then if sqlerrm='EDIT_FAILED' then raise; end if; end;
 perform public.consultation_analysis_failed('26000000-0000-4000-8000-000000000004',(a->>'token')::uuid);
 perform pg_temp.check(public.consultation_analysis_claim('26000000-0000-4000-8000-000000000004','2026-09-26T12:00:00Z',null)->>'status'='200','fallo confirmado habilita nuevo intento');
 perform pg_temp.check(public.consultation_analysis_claim('26000000-0000-4000-8000-000000000004','2026-09-25T12:00:00Z',null)->>'status'='409','versión anterior rechazada');
end $$;
reset role;
insert into public.consultations(id,doctor_id,status,ai_output) values('26000000-0000-4000-8000-000000000006','26000000-0000-4000-8000-000000000001','ai_generated',${q(fixture)});
select pg_temp.check(public.clinical_result_valid(${q(result)},false),'plan completo');
select pg_temp.check(not public.clinical_result_valid(${q({ ...result, carePlan: emptyCarePlan() })},false),'plan pendiente no firmable');
select pg_temp.check(public.clinical_result_valid(${q({ ...result, carePlan: emptyCarePlan() })},true),'plan pendiente recuperable');
set local request.jwt.claim.sub='26000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ declare a jsonb; token jsonb; signed jsonb; begin
 a:=public.ux04b_review('26000000-0000-4000-8000-000000000006');
 a:=public.ux04b_review('26000000-0000-4000-8000-000000000006',jsonb_build_object('kind','create','operationId',gen_random_uuid(),'previousGeneration',null,'originalRef',a->>'originalRef','content',${q(packReview(fixture, states, "", result))}));
 perform pg_temp.check(a->>'status'='200','parcial con plan');
 token:=jsonb_build_object('generation',a->>'generation','version',a->'version','originalRef',a->>'originalRef');
 signed:=public.ux04b_validate('26000000-0000-4000-8000-000000000006',token,jsonb_set(${q(output)},'{medicalResult,carePlan,referralNote}','"Cambio no revisado"'));
 perform pg_temp.check(signed->>'status'='400','no firmar plan distinto de previa');
 perform pg_temp.check((select status from public.consultations where id='26000000-0000-4000-8000-000000000006')='ai_generated','fallo no cierra');
 signed:=public.ux04b_validate('26000000-0000-4000-8000-000000000006',token,${q(output)});
 perform pg_temp.check(signed->>'status'='200','firma integrada');
 perform pg_temp.check((select follow_up_date='2026-12-30' and follow_up_required and follow_up_notes='Control ficticio.' and interconsultation_decision='accepted' and interconsultation_notes='Valoración ficticia.' from public.consultations where id='26000000-0000-4000-8000-000000000006'),'proyección atómica del plan');
 perform pg_temp.check((select result->'carePlan' from public.clinical_results where consultation_id='26000000-0000-4000-8000-000000000006')=${q(result.carePlan)},'plan en resultado firmado');
 begin update public.consultations set follow_up_date='2026-12-31' where id='26000000-0000-4000-8000-000000000006'; raise exception 'GUARD_FAILED'; exception when raise_exception then if sqlerrm='GUARD_FAILED' then raise; end if; end;
end $$;
rollback;
`
fs.writeFileSync("/tmp/consultation-workspace.sql", sql)
console.log(
  "OK: decisiones válidas, plan pendiente recuperable, firma requiere plan completo, v2 compatible. SQL transaccional generado.",
)
