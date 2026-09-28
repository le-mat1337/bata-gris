import fs from "node:fs"
import { load, contract } from "./lib/load-ts.mjs"
const m = load("lib/schemas/medical-result.ts"),
  p = load("lib/schemas/partial-review.ts"),
  { SPECIALTIES } = load("lib/consultations/specialties.ts")
const quote = (v) => "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb"
let sql = `-- Generated with scripts/generate-workspace-contracts.mjs. Compatible optional extension of v2.\ncreate or replace function public.clinical_result_valid(v jsonb,pending boolean default false) returns boolean language sql immutable set search_path='' as $$
 select (pending and v='null'::jsonb) or (public.ux04b_matches_contract(v,case when pending then ${quote(contract(p.partialMedicalResultSchema))} else ${quote(contract(m.medicalResultSchema))} end)
 and (pending or not v ? 'carePlan' or (
 v->'carePlan'->'followUpRequired' <> 'null'::jsonb
 and (v->'carePlan'->>'followUpRequired' <> 'true' or coalesce(public.clinical_date_valid(v->'carePlan'->>'followUpDate'),false))
 and v->'carePlan'->>'referralDecision' <> 'pending'
 and (v->'carePlan'->>'referralDecision' <> 'accepted' or (${quote(SPECIALTIES)} @> jsonb_build_array(v->'carePlan'->>'referralSpecialty') and length(btrim(v->'carePlan'->>'referralNote'))>0))
 )));
$$;
`
const original = fs.readFileSync("supabase/migrations/202609230008_verification.sql", "utf8")
let validate = original.slice(original.indexOf("create or replace function public.ux04b_validate"))
validate = validate.replace(
  "    validation_notes=nullif(p_output->>'validationNotes',''),validated_at=stamp,last_activity_at=stamp where id=p_id;",
  `    validation_notes=nullif(p_output->>'validationNotes',''),validated_at=stamp,last_activity_at=stamp,
    follow_up_required=case when p_output->'medicalResult' ? 'carePlan' then (p_output->'medicalResult'->'carePlan'->>'followUpRequired')::boolean else c.follow_up_required end,
    follow_up_date=case when p_output->'medicalResult' ? 'carePlan' then case when p_output->'medicalResult'->'carePlan'->>'followUpRequired'='true' then (p_output->'medicalResult'->'carePlan'->>'followUpDate')::date else null end else c.follow_up_date end,
    follow_up_notes=case when p_output->'medicalResult' ? 'carePlan' then p_output->'medicalResult'->'seguimiento'->>'valor' else c.follow_up_notes end,
    interconsultation_decision=case when p_output->'medicalResult' ? 'carePlan' then p_output->'medicalResult'->'carePlan'->>'referralDecision' else c.interconsultation_decision end,
    interconsultation_specialty=case when p_output->'medicalResult' ? 'carePlan' then case when p_output->'medicalResult'->'carePlan'->>'referralDecision'='accepted' then nullif(p_output->'medicalResult'->'carePlan'->>'referralSpecialty','') else null end else c.interconsultation_specialty end,
    interconsultation_notes=case when p_output->'medicalResult' ? 'carePlan' then nullif(p_output->'medicalResult'->'carePlan'->>'referralNote','') else c.interconsultation_notes end,
    interconsultation_decided_at=case when p_output->'medicalResult' ? 'carePlan' then stamp else c.interconsultation_decided_at end
    where id=p_id;`,
)
sql += validate
sql += `
create function public.consultation_workspace_available() returns boolean language sql stable security definer set search_path='' as $$ select public.clinical_result_available(); $$;
revoke all on function public.consultation_workspace_available() from public,anon,service_role;
grant execute on function public.consultation_workspace_available() to authenticated;
-- Once included in the signed output, care-plan projections cannot be edited independently.
create function public.consultation_care_plan_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='validated' and old.doctor_validated_output->'medicalResult' ? 'carePlan' and
 (row(new.follow_up_required,new.follow_up_date,new.follow_up_notes,new.interconsultation_decision,new.interconsultation_specialty,new.interconsultation_notes,new.interconsultation_decided_at) is distinct from
 row(old.follow_up_required,old.follow_up_date,old.follow_up_notes,old.interconsultation_decision,old.interconsultation_specialty,old.interconsultation_notes,old.interconsultation_decided_at)) then raise exception 'Seguimiento firmado inmutable'; end if;
 return new;
end $$;
revoke all on function public.consultation_care_plan_guard() from public,anon,authenticated,service_role;
create trigger consultation_care_plan_guard before update on public.consultations for each row execute function public.consultation_care_plan_guard();
`
fs.writeFileSync("supabase/migrations/202609260002_consultation_care_plan.sql", sql)
