-- Generated with scripts/generate-workspace-contracts.mjs. Compatible optional extension of v2.
create or replace function public.clinical_result_valid(v jsonb,pending boolean default false) returns boolean language sql immutable set search_path='' as $$
 select (pending and v='null'::jsonb) or (public.ux04b_matches_contract(v,case when pending then '{"type":"object","props":{"carePlan":{"type":"object","props":{"followUpRequired":{"any":[{"type":"boolean"},{"type":"null"}]},"followUpDate":{"any":[{"type":"string","min":0,"max":10},{"type":"null"}]},"referralDecision":{"enum":["pending","accepted","dismissed","not_applicable"]},"referralSpecialty":{"type":"string","min":0,"max":200},"referralNote":{"type":"string","min":0,"max":2000}},"optional":true},"motivo":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"antecedentes":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"hallazgos":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"triage":{"any":[{"any":[{"type":"object","props":{"origen":{"enum":["sin_clasificacion"]},"fundamento":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"origen":{"enum":["medico","ia_aceptada"]},"nivel":{"enum":["bajo","moderado","alto","emergencia"]},"fundamento":{"type":"string","min":1,"max":20000}}}]},{"type":"object","props":{"origen":{"enum":["sin_clasificacion"]},"fundamento":{"enum":[""]}}},{"type":"object","props":{"origen":{"enum":["medico","ia_aceptada"]},"nivel":{"enum":["bajo","moderado","alto","emergencia"]},"fundamento":{"enum":[""]}}}]},"diagnosticos":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"descripcion":{"type":"string","min":0,"max":2000},"estado":{"enum":["provisional","confirmado","descartado"]},"codificacion":{"any":[{"type":"object","props":{"sistema":{"enum":["CIE-11-MMS","CIE-10"]},"codigo":{"type":"string","min":1,"max":200},"descripcion":{"type":"string","min":0,"max":1000},"version":{"type":"string","min":1,"max":100},"entidad":{"any":[{"type":"string","min":0,"max":500},{"type":"null"}]},"estado":{"enum":["verificado","no_verificado","invalido"]}}},{"type":"null"}]}}}},"indicaciones":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"pautasAlarma":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"seguimiento":{"any":[{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"enum":[""]}}}]},"observaciones":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"referenciaConsulta":{"any":[{"type":"string","min":0,"uuid":true},{"type":"null"}]},"referenciaObservacion":{"any":[{"type":"string","min":0,"uuid":true},{"type":"null"}]},"evolucion":{"enum":["nuevo","persistente","resuelto"]},"texto":{"type":"string","min":0,"max":2000}}}}}}'::jsonb else '{"type":"object","props":{"carePlan":{"type":"object","props":{"followUpRequired":{"any":[{"type":"boolean"},{"type":"null"}]},"followUpDate":{"any":[{"type":"string","min":0,"max":10},{"type":"null"}]},"referralDecision":{"enum":["pending","accepted","dismissed","not_applicable"]},"referralSpecialty":{"type":"string","min":0,"max":200},"referralNote":{"type":"string","min":0,"max":2000}},"optional":true},"motivo":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"antecedentes":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"hallazgos":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"triage":{"any":[{"type":"object","props":{"origen":{"enum":["sin_clasificacion"]},"fundamento":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"origen":{"enum":["medico","ia_aceptada"]},"nivel":{"enum":["bajo","moderado","alto","emergencia"]},"fundamento":{"type":"string","min":1,"max":20000}}}]},"diagnosticos":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"descripcion":{"type":"string","min":1,"max":2000},"estado":{"enum":["provisional","confirmado","descartado"]},"codificacion":{"any":[{"type":"object","props":{"sistema":{"enum":["CIE-11-MMS","CIE-10"]},"codigo":{"type":"string","min":1,"max":200},"descripcion":{"type":"string","min":0,"max":1000},"version":{"type":"string","min":1,"max":100},"entidad":{"any":[{"type":"string","min":0,"max":500},{"type":"null"}]},"estado":{"enum":["verificado","no_verificado","invalido"]}}},{"type":"null"}]}}}},"indicaciones":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"pautasAlarma":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"seguimiento":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1,"max":20000}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"observaciones":{"type":"array","min":0,"max":100,"item":{"type":"object","props":{"id":{"type":"string","min":0,"uuid":true},"referenciaConsulta":{"any":[{"type":"string","min":0,"uuid":true},{"type":"null"}]},"referenciaObservacion":{"any":[{"type":"string","min":0,"uuid":true},{"type":"null"}]},"evolucion":{"enum":["nuevo","persistente","resuelto"]},"texto":{"type":"string","min":1,"max":2000}}}}}}'::jsonb end)
 and (pending or not v ? 'carePlan' or (
 v->'carePlan'->'followUpRequired' <> 'null'::jsonb
 and (v->'carePlan'->>'followUpRequired' <> 'true' or coalesce(public.clinical_date_valid(v->'carePlan'->>'followUpDate'),false))
 and v->'carePlan'->>'referralDecision' <> 'pending'
 and (v->'carePlan'->>'referralDecision' <> 'accepted' or ('["Alergia e Inmunología","Anatomía Patológica","Anestesiología","Angiología General y Hemodinamia","Cardiología","Cardiología Infantil","Cirugía General","Cirugía Cardiovascular","Cirugía de Cabeza y Cuello","Cirugía de Tórax (Cirugía Torácica)","Cirugía Infantil (Cirugía Pediátrica)","Cirugía Plástica y Reparadora","Cirugía Vascular Periférica","Clínica Médica","Coloproctología","Dermatología","Diagnóstico por Imágenes","Endocrinología","Endocrinología Infantil","Farmacología Clínica","Fisiatría (Medicina Física y Rehabilitación)","Gastroenterología","Gastroenterología Infantil","Genética Médica","Geriatría","Ginecología","Hematología","Hematología Infantil","Hemoterapia e Inmunohematología","Infectología","Infectología Infantil","Medicina del Deporte","Medicina General y/o Medicina de Familia","Medicina Legal","Medicina Nuclear","Medicina del Trabajo","Nefrología","Nefrología Infantil","Neonatología","Neumonología","Neumonología Infantil","Neurocirugía","Neurología","Neurología Infantil","Nutrición","Obstetricia","Oftalmología","Oncología","Oncología Infantil","Ortopedia y Traumatología","Otorrinolaringología","Pediatría","Psiquiatría","Psiquiatría Infanto Juvenil","Radioterapia o Terapia Radiante","Reumatología","Reumatología Infantil","Terapia Intensiva","Terapia Intensiva Infantil","Tocoginecología","Toxicología","Urología","OTRA"]'::jsonb @> jsonb_build_array(v->'carePlan'->>'referralSpecialty') and length(btrim(v->'carePlan'->>'referralNote'))>0))
 )));
$$;
create or replace function public.ux04b_validate(p_id uuid, p_token jsonb, p_output jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.consultations%rowtype; cyc public.partial_review_cycles%rowtype;
  r public.partial_reviews%rowtype; s jsonb; d jsonb; original jsonb; ref text;
  seen text[] := '{}'; k text; stamp timestamptz; result jsonb; counts jsonb;
  final_sections jsonb := '[]';
  section_labels jsonb := '{"resumenClinico":"Resumen clínico","datosClinicosEstructurados":"Datos clínicos estructurados","triage":"Triage orientativo","diagnosticosDiferenciales":"Diagnósticos diferenciales sugeridos","pautasAlarma":"Pautas de alarma","preguntasFaltantes":"Preguntas faltantes","sugerenciasMedicas":"Sugerencias médicas a considerar","limitaciones":"Limitaciones","disclaimer":"Disclaimer"}';
  keys text[] := array['resumenClinico','datosClinicosEstructurados','triage','diagnosticosDiferenciales',
    'pautasAlarma','preguntasFaltantes','sugerenciasMedicas','limitaciones','disclaimer'];
begin
  -- Lectura bajo el mismo bloqueo y con expiración oportunista; devuelve códigos sin contenido en errores.
  result := public.ux04b_review(p_id);
  if result->>'status' <> '200' then return result - 'analysis'; end if;
  select * into c from public.consultations where id=p_id;
  select * into cyc from public.partial_review_cycles where consultation_id=p_id;
  select * into r from public.partial_reviews where consultation_id=p_id;
  ref := result->>'originalRef';
  if jsonb_typeof(p_token) is distinct from 'object' or p_token - array['generation','version','originalRef'] <> '{}'::jsonb
    or not p_token ?& array['generation','version','originalRef'] then return '{"status":400}'::jsonb; end if;
  if c.status <> 'ai_generated' or cyc.state is distinct from 'active'
    or p_token->>'generation' is distinct from cyc.generation::text
    or p_token->'version' is distinct from to_jsonb(cyc.version)
    or p_token->>'originalRef' is distinct from ref or r.original_ref is distinct from ref
    then return '{"status":409}'::jsonb; end if;
  if p_output->>'validationVersion' = 'clinical-validation.v2' then
    if r.content->>'schemaVersion' is distinct from 'partial-review.v2'
      or not public.clinical_result_valid(p_output->'medicalResult',false)
      or p_output->'medicalResult' is distinct from r.content->'medicalResult'
      then return '{"status":400}'::jsonb; end if;
    -- Only server verified terminology may carry verified status (catalogue integration follows).
    if not public.clinical_result_references_valid(c,p_output->'medicalResult') then return '{"status":400}'::jsonb; end if;
    if p_output->'medicalResult'->'triage'->>'origen' = 'ia_aceptada' and
      (p_output->'medicalResult'->'triage'->>'nivel' is distinct from c.ai_output->'analysis'->'triage'->>'nivel'
       or p_output->'medicalResult'->'triage'->>'fundamento' is distinct from c.ai_output->'analysis'->'triage'->>'fundamento'
       or not exists(select 1 from jsonb_array_elements(p_output->'sections') x where x->>'sectionKey'='triage' and x->>'action'='accepted'))
       then return '{"status":400}'::jsonb; end if;
  elsif p_output ? 'medicalResult' or r.content->>'schemaVersion'='partial-review.v2' then return '{"status":400}'::jsonb;
  end if;
  if jsonb_typeof(p_output) is distinct from 'object'
    or p_output - array['sourceAiMetadata','sections','validationNotes','validatedByDoctorAt','validationVersion','medicalResult'] <> '{}'::jsonb
    or not p_output ?& array['sourceAiMetadata','sections','validatedByDoctorAt','validationVersion']
    or p_output->>'validationVersion' not in ('clinical-validation.v1','clinical-validation.v2')
    or p_output->'sourceAiMetadata' is distinct from c.ai_output->'metadata'
    or jsonb_typeof(p_output->'sections') <> 'array'
    or (p_output ? 'validationNotes' and (jsonb_typeof(p_output->'validationNotes') <> 'string' or length(p_output->>'validationNotes')>5000))
    or coalesce(p_output->>'validationNotes','') <> public.ux04b_trim(r.content->>'validationNotes')
    then return '{"status":400}'::jsonb; end if;
  if jsonb_array_length(p_output->'sections') <> 9 or jsonb_array_length(r.content->'sections') <> 9 then return '{"status":400}'::jsonb; end if;
  for s in select value from jsonb_array_elements(p_output->'sections') loop
    k := s->>'sectionKey';
    if k is null or not k = any(keys) or k = any(seen)
      or jsonb_typeof(s) <> 'object' or s - array['sectionKey','label','action','original','final','note'] <> '{}'::jsonb
      or not s ?& array['sectionKey','label','action','original','final']
      or s->>'action' is null or s->>'action' not in ('accepted','edited','rejected')
      or (s ? 'note' and (jsonb_typeof(s->'note') <> 'string' or length(s->>'note') > 2000))
      then return '{"status":400}'::jsonb; end if;
    seen := array_append(seen,k);
    select value into d from jsonb_array_elements(r.content->'sections') where value->>'sectionKey'=k;
    if d->>'action' is distinct from s->>'action' then return '{"status":409}'::jsonb; end if;
    original := case when k='datosClinicosEstructurados' then c.ai_output->'structuredData' else c.ai_output->'analysis'->k end;
    if original is null or s->'original' is distinct from original then return '{"status":400}'::jsonb; end if;
    if s->>'action'='accepted' and s->'final' is distinct from original then return '{"status":400}'::jsonb; end if;
    if s->>'action'='edited' then
      if jsonb_typeof(s->'final') <> 'string' or length(public.ux04b_trim(s->>'final')) not between 1 and 20000
        or (d->'editedText'->>'kind'='text' and s->>'final' <> public.ux04b_trim(d->'editedText'->>'value'))
        or (d->'editedText'->>'kind'='original' and s->>'final' is distinct from public.ux04b_trim(public.ux04b_original_text(k,c.ai_output)))
        or coalesce(s->>'note','') <> public.ux04b_trim(d->>'note') then return '{"status":400}'::jsonb; end if;
    end if;
    if s->>'action'='rejected' and (s->'final' <> 'null'::jsonb or length(public.ux04b_trim(coalesce(s->>'note',''))) not between 1 and 2000
      or s->>'note' <> public.ux04b_trim(d->>'note')) then return '{"status":400}'::jsonb; end if;
    if s->>'action'='accepted' then s:=s-'note'; end if;
    final_sections:=final_sections||jsonb_build_array(jsonb_set(s,'{label}',section_labels->k));
  end loop;
  p_output:=jsonb_set(p_output,'{sections}',final_sections);
  stamp := clock_timestamp();
  -- Verificar otra vez el borde luego de validar el payload.
  if stamp >= r.expires_at then return '{"status":409}'::jsonb; end if;
  delete from public.partial_reviews where consultation_id=p_id;
  update public.partial_review_cycles set state='validated',closed_at=stamp where consultation_id=p_id;
  update public.consultations set status='validated',
    doctor_validated_output=jsonb_set(p_output,'{validatedByDoctorAt}',to_jsonb(stamp)),
    validation_notes=nullif(p_output->>'validationNotes',''),validated_at=stamp,last_activity_at=stamp,
    follow_up_required=case when p_output->'medicalResult' ? 'carePlan' then (p_output->'medicalResult'->'carePlan'->>'followUpRequired')::boolean else c.follow_up_required end,
    follow_up_date=case when p_output->'medicalResult' ? 'carePlan' then case when p_output->'medicalResult'->'carePlan'->>'followUpRequired'='true' then (p_output->'medicalResult'->'carePlan'->>'followUpDate')::date else null end else c.follow_up_date end,
    follow_up_notes=case when p_output->'medicalResult' ? 'carePlan' then p_output->'medicalResult'->'seguimiento'->>'valor' else c.follow_up_notes end,
    interconsultation_decision=case when p_output->'medicalResult' ? 'carePlan' then p_output->'medicalResult'->'carePlan'->>'referralDecision' else c.interconsultation_decision end,
    interconsultation_specialty=case when p_output->'medicalResult' ? 'carePlan' then case when p_output->'medicalResult'->'carePlan'->>'referralDecision'='accepted' then nullif(p_output->'medicalResult'->'carePlan'->>'referralSpecialty','') else null end else c.interconsultation_specialty end,
    interconsultation_notes=case when p_output->'medicalResult' ? 'carePlan' then nullif(p_output->'medicalResult'->'carePlan'->>'referralNote','') else c.interconsultation_notes end,
    interconsultation_decided_at=case when p_output->'medicalResult' ? 'carePlan' then stamp else c.interconsultation_decided_at end
    where id=p_id;
  select jsonb_object_agg(action,n) into counts from (
    select action,count(*) n from jsonb_to_recordset(p_output->'sections') as x(action text) group by action
  ) a;
  insert into public.audit_logs(consultation_id,actor_id,action,before,after) values
    (p_id,auth.uid(),'clinical_analysis_validated','{"status":"ai_generated"}',jsonb_build_object('status','validated','sections',counts,'validationVersion',p_output->>'validationVersion')),
    (p_id,auth.uid(),'partial_review_validated',null,jsonb_build_object('generation',cyc.generation,'version',cyc.version));
  insert into public.audit_logs(consultation_id,actor_id,action,before,after)
    select p_id,auth.uid(),'clinical_section_validated',jsonb_build_object('sectionKey',value->>'sectionKey','action','ai_generated'),
      jsonb_build_object('sectionKey',value->>'sectionKey','action',value->>'action') from jsonb_array_elements(p_output->'sections');
  return '{"status":200}'::jsonb;
end $$;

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
