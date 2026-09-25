// Disposable SQL fixtures: transaction rolled back, no real patient data.
import fs from "node:fs"
import { load } from "./lib/load-ts.mjs"
const { emptyMedicalResult } = load("lib/schemas/medical-result.ts")
const { SPECIALTIES, canonicalSpecialty } = load("lib/consultations/specialties.ts")
const { buildFollowUpReport } = load("lib/reports/final-report-data.ts")
const { metricsPeriod } = load("lib/metrics/clinical.ts")
import assert from "node:assert/strict"
assert.equal(SPECIALTIES.length, 63)
assert.equal(canonicalSpecialty("  CARDIOLOGIA  "), "Cardiología")
assert.equal(canonicalSpecialty("otra"), "OTRA")
assert.equal(canonicalSpecialty("guardia"), null)
assert.deepEqual(metricsPeriod(new URLSearchParams(), new Date("2026-10-01T01:00:00Z")), {
  mode: "month",
  start: "2026-09-01",
  end: "2026-10-01",
})
assert.deepEqual(
  metricsPeriod(new URLSearchParams("period=previous"), new Date("2026-01-15T12:00:00Z")),
  { mode: "previous", start: "2025-12-01", end: "2026-01-01" },
)
assert.throws(() =>
  metricsPeriod(new URLSearchParams("period=custom&start=2026-02-30&through=2026-03-01")),
)
const reportInput = {
  required: false,
  date: null,
  notes: null,
  interconsultationDecision: "accepted",
  interconsultationNotes: null,
}
assert.equal(
  buildFollowUpReport({ ...reportInput, interconsultationSpecialty: "CARDIOLOGIA" })
    .interconsultationSpecialty,
  "Cardiología",
)
assert.match(
  buildFollowUpReport({ ...reportInput, interconsultationSpecialty: "Guardia" })
    .interconsultationSpecialty,
  /histórica/,
)
assert.equal(
  buildFollowUpReport({ ...reportInput, interconsultationSpecialty: "OTRA" })
    .interconsultationSpecialty,
  "OTRA",
)
const migration = fs.readFileSync("supabase/migrations/202609250001_metrics.sql", "utf8")
for (const [i, specialty] of SPECIALTIES.entries())
  assert(migration.includes(`('${specialty}',${i})`), "SQL/catalog drift")
const uuid = (n) => `25000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const dx = (description, state = "confirmado", coding = null) => ({
  id: uuid(100),
  descripcion: description,
  estado: state,
  codificacion: coding,
})
const code = (estado, version = "2026", sistema = "CIE-10") => ({
  estado,
  version,
  sistema,
  codigo: "Z00",
  descripcion: "Ficticio",
  entidad: null,
})
const results = [
  {
    ...emptyMedicalResult(),
    triage: { origen: "medico", nivel: "bajo", fundamento: "Fixture" },
    diagnosticos: [
      dx("Hipertensión"),
      dx(" HIPERTENSIÓN "),
      dx("Provisional", "provisional"),
      dx("Descartado", "descartado"),
      dx("Verificado", "confirmado", code("verificado")),
      dx("Manual", "confirmado", code("no_verificado")),
      dx(" MANUAL ", "confirmado", { ...code("no_verificado"), codigo: " z00 " }),
      dx("Sin código"),
    ],
  },
  {
    ...emptyMedicalResult(),
    triage: { origen: "medico", nivel: "alto", fundamento: "Fixture" },
    diagnosticos: [
      dx("hipertensión"),
      dx("Otro nombre", "confirmado", code("verificado")),
      dx("Verificado versión distinta", "confirmado", code("verificado", "2025")),
      dx("Manual", "confirmado", code("no_verificado", "2026", "CIE-11-MMS")),
    ],
  },
  {
    ...emptyMedicalResult(),
    triage: { origen: "sin_clasificacion", fundamento: "Sin datos" },
    diagnosticos: [dx("Hipertensión")],
  },
  {
    ...emptyMedicalResult(),
    triage: { origen: "medico", nivel: "emergencia", fundamento: "Fixture" },
    diagnosticos: [dx("Solo anónimo")],
  },
  {
    ...emptyMedicalResult(),
    triage: { origen: "sin_clasificacion", fundamento: "Sin datos" },
    diagnosticos: [],
  },
]
const json = (v) => `'${JSON.stringify(v).replaceAll("'", "''")}'::jsonb`
let sql = `begin;
create function pg_temp.check(ok boolean,label text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'Fallo: %',label; end if; end $$;
insert into auth.users(id,email) values('${uuid(1)}','metrics-a@example.test'),('${uuid(2)}','metrics-b@example.test');
insert into public.doctors(id,name,email,license_number) values('${uuid(1)}','Métricas ficticias','metrics-a@example.test','FICTICIO'),('${uuid(2)}','Otro ficticio','metrics-b@example.test','FICTICIO');
insert into public.patients(id,doctor_id,birth_date,coverage_status) values('${uuid(3)}','${uuid(1)}','1996-09-15','with_coverage'),('${uuid(4)}','${uuid(1)}',null,'without_coverage');
-- Historical specialties deliberately predate the new constraint.
alter table public.consultations disable trigger specialty_catalog;
insert into public.consultations(id,doctor_id,patient_id,status,created_at,validated_at,follow_up_required,follow_up_date,interconsultation_decision,interconsultation_specialty) values
${Array.from({ length: 8 }, (_, i) => `('${uuid(10 + i)}','${uuid(1)}',${i === 3 || i > 4 ? "null" : `'${uuid(i === 2 ? 4 : 3)}'`},'validated','${i === 6 ? "2026-09-01T02:59:59Z" : i === 7 ? "2026-10-01T03:00:00Z" : i === 0 ? "2026-09-01T03:00:00Z" : "2026-09-20T12:00:00Z"}','2026-09-24T12:00:00Z',${i === 0 ? "true" : i === 1 ? "false" : "null"},${i === 0 ? "'2026-10-02'" : "null"},'accepted',${i === 0 ? "'  CARDIOLOGIA  '" : i === 1 ? "'OTRA'" : i === 2 ? "'Guardia histórica'" : "null"})`).join(",\n")};
alter table public.consultations enable trigger specialty_catalog;
${results.map((r, i) => `insert into public.clinical_results(consultation_id,doctor_id,patient_id,consultation_at,signed_at,result) select id,doctor_id,patient_id,created_at,validated_at,${json(r)} from public.consultations where id='${uuid(10 + i)}';`).join("\n")}
set local request.jwt.claim.sub='${uuid(1)}';
set local role authenticated;
select pg_temp.check(public.specialty_normalized(E'\\tCARDIOLOGÍA\\t')='cardiologia','normalización de acentos combinados y espacios');
do $$ declare b jsonb; rec jsonb; row jsonb; begin
 b:=public.metrics_block('2026-09-01','2026-10-01','cohorte');
 perform pg_temp.check(b->>'total'='6' and b->>'patients'='2' and b->>'anonymous'='2','cohorte, anónimos y límites locales');
 perform pg_temp.check(b->>'compatible'='5' and b->>'unavailable'='1' and b->>'diagnosed'='4' and b->>'emptyDiagnoses'='1','cobertura clínica');
 b:=public.metrics_block('2026-09-01','2026-10-01','diagnosticos');
 perform pg_temp.check(b->>'base'='2','base pacientes con diagnóstico');
 perform pg_temp.check(jsonb_array_length(b->'rows')=6,'manuales/versiones/sistemas separados, descartados y anónimos excluidos');
 perform pg_temp.check((select x->>'count' from jsonb_array_elements(b->'rows') x where x->>'label' ilike '%hipertensión%')='2','deduplicación de pacientes repetidos');
 for row in select * from jsonb_array_elements(b->'rows') loop
 rec:=public.metrics_records('2026-09-01','2026-10-01','diagnosticos','confirmado',row->>'key');
 perform pg_temp.check(rec->>'patients'=row->>'count','concordancia gráfico/detalle por diagnóstico');
 end loop;
 b:=public.metrics_block('2026-09-01','2026-10-01','diagnosticos','provisional');
 perform pg_temp.check(b->>'base'='1' and jsonb_array_length(b->'rows')=1,'estados separados');
 b:=public.metrics_block('2026-09-01','2026-10-01','triage');
 perform pg_temp.check(b->>'base'='3' and b->>'unclassified'='2' and b->>'unavailable'='1','triage final y ausencia diferenciada');
 for row in select * from jsonb_array_elements(b->'rows') loop
 rec:=public.metrics_records('2026-09-01','2026-10-01','triage','confirmado',row->>'key');
 perform pg_temp.check(rec->>'total'=row->>'count','concordancia triage');
 end loop;
 b:=public.metrics_block('2026-09-01','2026-10-01','seguimientos');
 perform pg_temp.check(b->'rows' @> '[{"label":"Indicado","count":1},{"label":"No requerido","count":1},{"label":"Sin informar","count":4}]','opcionales preservados');
 perform pg_temp.check(public.metrics_records('2026-09-01','2026-10-01','seguimientos')->>'total'=b->>'followUp','concordancia seguimientos');
 b:=public.metrics_block('2026-09-01','2026-10-01','derivaciones');
 perform pg_temp.check(b->'rows' @> '[{"label":"Cardiología","count":1},{"label":"OTRA","count":1},{"label":"Sin especificar","count":3}]','normalización inequívoca, OTRA y nulo');
 for row in select * from jsonb_array_elements(b->'rows') loop
 rec:=public.metrics_records('2026-09-01','2026-10-01','derivaciones','confirmado',row->>'key');
 perform pg_temp.check(rec->>'total'=row->>'count','concordancia derivaciones');
 end loop;
 b:=public.metrics_block('2026-09-01','2026-10-01','edad');
 perform pg_temp.check(b->'rows' @> '[{"label":"30–44 años","count":1},{"label":"No informada","count":1}]','edad última consulta, pacientes únicos');
 b:=public.metrics_block('2026-09-01','2026-10-01','cobertura');
 perform pg_temp.check(b->'rows' @> '[{"label":"Con cobertura","count":1},{"label":"Sin cobertura","count":1}]','cobertura actual');
 update public.consultations set interconsultation_notes='Guardar otros campos',interconsultation_specialty='Guardia histórica' where id='${uuid(12)}';
 perform pg_temp.check((select interconsultation_specialty from public.consultations where id='${uuid(12)}')='Guardia histórica','preservar original');
 begin update public.consultations set interconsultation_specialty='Libre nuevo' where id='${uuid(12)}'; raise exception 'Debe rechazar'; exception when check_violation then null; end;
 update public.consultations set interconsultation_specialty='OTRA' where id='${uuid(12)}';
 perform pg_temp.check(public.metrics_block('2026-09-01','2026-10-01','derivaciones')->'rows' @> '[{"label":"OTRA","count":2}]','guardar y reagregar');
 end $$;
set local request.jwt.claim.sub='${uuid(2)}';
select pg_temp.check(public.metrics_block(null,null,'cohorte')->>'total'='0','RLS agregado otro médico');
select pg_temp.check(public.metrics_records(null,null,'cohorte')->>'total'='0','RLS listado otro médico');
set local request.jwt.claim.sub='${uuid(1)}';
reset role;
insert into public.consultations(doctor_id,status,created_at) select '${uuid(1)}','validated','2026-09-21T12:00:00Z' from generate_series(1,1100);
set local role authenticated;
select pg_temp.check(public.metrics_block(null,null,'cohorte')->>'total'='1108','sin límite de filas del cliente');
select pg_temp.check(jsonb_array_length(public.metrics_records(null,null,'cohorte','confirmado',null,2)->'rows')=20,'paginación servidor');
reset role;
alter table public.consultations drop constraint consultations_follow_up_date_check;
update public.consultations set follow_up_date=null where id='${uuid(10)}';
set local role authenticated;
select pg_temp.check(public.metrics_block('2026-09-01','2026-10-01','seguimientos')->>'incomplete'='1','histórico inconsistente identificado');
rollback;
`
fs.writeFileSync("/tmp/check-metrics.sql", sql)
console.log("OK catálogo y períodos; SQL generado en /tmp/check-metrics.sql")
