-- ADR-022. Forward-only. Preparación cerrada por defecto; NO instala ni agenda jobs.
-- No activar hasta verificar D22-04 por entorno. No toca deriva 0012/0013.
create table public.ux04b_activation (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into public.ux04b_activation values (true, false);
alter table public.ux04b_activation enable row level security;
revoke all on public.ux04b_activation from public, anon, authenticated, service_role;

create function public.ux04b_available() returns boolean
language sql stable security definer set search_path = '' as $$
  select enabled from public.ux04b_activation where singleton;
$$;
revoke all on function public.ux04b_available() from public, anon, service_role;
grant execute on function public.ux04b_available() to authenticated;

-- Un marcador por consulta, sin texto ni hash de contenido parcial. La generación
-- nueva invalida todas las peticiones de generaciones anteriores.
create table public.partial_review_cycles (
  consultation_id uuid primary key references public.consultations(id),
  generation uuid not null,
  version integer not null check (version > 0),
  state text not null check (state in ('active','discarded','expired','validated')),
  closed_at timestamptz
);
alter table public.partial_review_cycles enable row level security;
revoke all on public.partial_review_cycles from public, anon, authenticated, service_role;

create table public.partial_reviews (
  consultation_id uuid primary key references public.partial_review_cycles(consultation_id),
  doctor_id uuid not null references public.doctors(id),
  content jsonb not null,
  original_ref text not null,
  operation_id uuid not null,
  operation_kind text not null check (operation_kind in ('create','save')),
  operation_version integer not null,
  created_at timestamptz not null,
  last_content_change_at timestamptz not null,
  expires_at timestamptz not null
);
alter table public.partial_reviews enable row level security;
revoke all on public.partial_reviews from public, anon, authenticated, service_role;
grant select on public.partial_reviews to authenticated;
create policy "revisión vigente propia de médico activo" on public.partial_reviews for select to authenticated
using (doctor_id = auth.uid() and public.ux04b_available()
  and expires_at > clock_timestamp()
  and exists (select 1 from public.doctors d where d.id = auth.uid() and d.deactivated_at is null));
create index partial_reviews_expiry on public.partial_reviews(expires_at);

-- Validación SQL estricta también para RPC directa. Devuelve false sin reflejar
-- texto en excepciones/DETAIL. Las decisiones incompletas son trabajo, no firma.
create function public.ux04b_content_valid(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare s jsonb; keys text[] := array['resumenClinico','datosClinicosEstructurados','triage',
'diagnosticosDiferenciales','pautasAlarma','preguntasFaltantes','sugerenciasMedicas','limitaciones','disclaimer'];
seen text[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'object' or not p ?& array['schemaVersion','sections','validationNotes']
    or p - array['schemaVersion','sections','validationNotes'] <> '{}'::jsonb
    or p->>'schemaVersion' <> 'partial-review.v1'
    or jsonb_typeof(p->'validationNotes') <> 'string' or length(p->>'validationNotes') > 5000
    or jsonb_typeof(p->'sections') <> 'array' then return false; end if;
  if jsonb_array_length(p->'sections') > 9 then return false; end if;
  for s in select value from jsonb_array_elements(p->'sections') loop
    if jsonb_typeof(s) is distinct from 'object' or not s ?& array['sectionKey','action','editedText','note']
      or s - array['sectionKey','action','editedText','note'] <> '{}'::jsonb
      or jsonb_typeof(s->'sectionKey') <> 'string' or not (s->>'sectionKey' = any(keys)) or s->>'sectionKey' = any(seen)
      or jsonb_typeof(s->'action') not in ('null','string') or (s->'action' <> 'null'::jsonb and s->>'action' not in ('accepted','edited','rejected'))
      or jsonb_typeof(s->'note') <> 'string' or length(s->>'note') > 2000
      or jsonb_typeof(s->'editedText') <> 'object' then return false; end if;
    seen := array_append(seen, s->>'sectionKey');
    if s->'editedText'->>'kind' = 'original' then
      if s->'editedText' <> '{"kind":"original"}'::jsonb then return false; end if;
    elsif s->'editedText'->>'kind' = 'text' then
      if not (s->'editedText') ? 'value' or (s->'editedText') - array['kind','value'] <> '{}'::jsonb
        or jsonb_typeof(s->'editedText'->'value') <> 'string'
        or length(s->'editedText'->>'value') > 20000 then return false; end if;
    else return false; end if;
  end loop;
  return true;
exception when others then return false;
end $$;
revoke all on function public.ux04b_content_valid(jsonb) from public, anon, authenticated, service_role;

-- Intérprete de un contrato cerrado generado desde el Zod clínico vigente.
-- No evalúa SQL dinámico ni admite contratos suministrados por RPC clínica.
create function public.ux04b_matches_contract(v jsonb, spec jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare child jsonb; prop text; allowed text[];
begin
  if v is null then return false; end if;
  if spec ? 'any' then
    for child in select jsonb_array_elements(spec->'any') loop
      if public.ux04b_matches_contract(v,child) then return true; end if;
    end loop;
    return false;
  end if;
  if spec ? 'enum' then return (spec->'enum') @> jsonb_build_array(v); end if;
  if jsonb_typeof(v) is distinct from spec->>'type' then return false; end if;
  if spec->>'type'='object' then
    select coalesce(array_agg(key),'{}') into allowed from jsonb_object_keys(spec->'props') key;
    if v-allowed <> '{}'::jsonb then return false; end if;
    for prop,child in select key,value from jsonb_each(spec->'props') loop
      if not v ? prop then
        if not coalesce((child->>'optional')::boolean,false) then return false; end if;
      elsif not public.ux04b_matches_contract(v->prop,child) then return false; end if;
    end loop;
  elsif spec->>'type'='array' then
    if jsonb_array_length(v)<coalesce((spec->>'min')::int,0) then return false; end if;
    for child in select jsonb_array_elements(v) loop
      if not public.ux04b_matches_contract(child,spec->'item') then return false; end if;
    end loop;
  elsif spec->>'type'='string' then
    if length(v#>>'{}')<coalesce((spec->>'min')::int,0) then return false; end if;
  end if;
  return true;
exception when others then return false;
end $$;
revoke all on function public.ux04b_matches_contract(jsonb,jsonb) from public, anon, authenticated, service_role;

create function public.ux04b_analysis_valid(v jsonb) returns boolean
language sql immutable set search_path = '' as $$
 select public.ux04b_matches_contract(v, '{"type":"object","props":{"structuredData":{"type":"object","props":{"motivoConsulta":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"string","min":1}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"sintomas":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"array","min":0,"item":{"type":"string","min":1}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"alergias":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"array","min":0,"item":{"type":"string","min":1}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"medicacionActual":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"array","min":0,"item":{"type":"string","min":1}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"antecedentesPersonales":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"array","min":0,"item":{"type":"string","min":1}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"antecedentesFamiliares":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"array","min":0,"item":{"type":"string","min":1}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"antecedentesQuirurgicos":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"array","min":0,"item":{"type":"string","min":1}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"habitosToxicos":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"array","min":0,"item":{"type":"string","min":1}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"signosVitales":{"any":[{"type":"object","props":{"estado":{"enum":["informado"]},"valor":{"type":"object","props":{"temperatura":{"type":"string","min":0,"optional":true},"frecuenciaCardiaca":{"type":"string","min":0,"optional":true},"presionArterial":{"type":"string","min":0,"optional":true},"saturacionOxigeno":{"type":"string","min":0,"optional":true}}}}},{"type":"object","props":{"estado":{"enum":["negado_explicitamente"]}}},{"type":"object","props":{"estado":{"enum":["no_informado"]}}}]},"datosContextuales":{"type":"object","props":{"edadMencionada":{"any":[{"type":"string","min":0},{"type":"null"}]},"generoMencionado":{"any":[{"type":"string","min":0},{"type":"null"}]},"embarazoMencionado":{"enum":["informado","negado_explicitamente","no_informado"]}}}}},"analysis":{"type":"object","props":{"resumenClinico":{"type":"string","min":1},"triage":{"type":"object","props":{"nivel":{"enum":["bajo","moderado","alto","emergencia"]},"scoreNumerico":{"any":[{"enum":[1]},{"enum":[2]},{"enum":[3]},{"enum":[4]}]},"fundamento":{"type":"string","min":1},"redFlags":{"type":"array","min":0,"item":{"type":"string","min":0}},"esOrientativo":{"enum":[true]}}},"diagnosticosDiferenciales":{"type":"array","min":0,"item":{"type":"object","props":{"nombre":{"type":"string","min":1},"cie10":{"type":"string","min":0,"optional":true},"probabilidad":{"enum":["baja","media","alta"]},"fundamento":{"type":"string","min":1},"evidenciaAFavor":{"type":"array","min":0,"item":{"type":"string","min":0}},"evidenciaEnContra":{"type":"array","min":0,"item":{"type":"string","min":0}}}}},"pautasAlarma":{"type":"array","min":0,"item":{"type":"string","min":0}},"preguntasFaltantes":{"type":"array","min":0,"item":{"type":"string","min":0}},"sugerenciasMedicas":{"type":"array","min":0,"item":{"type":"string","min":0}},"limitaciones":{"type":"array","min":1,"item":{"type":"string","min":0}},"disclaimer":{"type":"string","min":1}}},"metadata":{"type":"object","props":{"promptVersion":{"enum":["clinical-analysis.v1","clinical-analysis.v2"]},"modelUsed":{"type":"string","min":1}}}}}'::jsonb);
$$;
revoke all on function public.ux04b_analysis_valid(jsonb) from public, anon, authenticated, service_role;

-- Espejo SQL de sectionOriginalToText para verificar la precarga incluso por RPC
-- directa. Paridad probada con el serializador TypeScript; no guarda una copia.
create function public.ux04b_original_text(k text, ai jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare o jsonb := ai->'analysis'; sd jsonb := ai->'structuredData'; item jsonb; field text;
  lines text[] := '{}'; parts text[] := '{}'; value text; label text; n integer := 0;
  missing text := 'no informado — información faltante, indagar antes de cualquier conducta';
  labels jsonb := '{"motivoConsulta":"Motivo de consulta","sintomas":"Síntomas","alergias":"Alergias","medicacionActual":"Medicación actual","antecedentesPersonales":"Antecedentes personales","antecedentesFamiliares":"Antecedentes familiares","antecedentesQuirurgicos":"Antecedentes quirúrgicos","habitosToxicos":"Hábitos tóxicos","temperatura":"Temperatura","frecuenciaCardiaca":"Frecuencia cardíaca","presionArterial":"Presión arterial","saturacionOxigeno":"Saturación de oxígeno"}';
begin
  if k in ('resumenClinico','disclaimer') then return o->>k; end if;
  if k in ('pautasAlarma','preguntasFaltantes','sugerenciasMedicas','limitaciones') then
    select coalesce(string_agg('- '||v,E'\n' order by ord),'') into value from jsonb_array_elements_text(o->k) with ordinality as x(v,ord);
    return value;
  end if;
  if k='triage' then
    item:=o->k;
    lines:=array['Nivel orientativo: '||(item->>'nivel')||' (score '||(item->>'scoreNumerico')||'/4)','Fundamento: '||(item->>'fundamento')];
    if jsonb_array_length(item->'redFlags')>0 then
      lines:=array_append(lines,'Red flags:');
      for value in select jsonb_array_elements_text(item->'redFlags') loop lines:=array_append(lines,'- '||value); end loop;
    end if;
    return array_to_string(lines,E'\n');
  end if;
  if k='diagnosticosDiferenciales' then
    for item in select jsonb_array_elements(o->k) loop
      n:=n+1;
      lines:=array[n||'. '||(item->>'nombre')||' (probabilidad '||(item->>'probabilidad')||case when coalesce(item->>'cie10','')<>'' then '; CIE-10 a verificar: '||(item->>'cie10') else '' end||')','   Fundamento: '||(item->>'fundamento')];
      if jsonb_array_length(item->'evidenciaAFavor')>0 then
        select string_agg(v,'; ' order by ord) into value from jsonb_array_elements_text(item->'evidenciaAFavor') with ordinality as x(v,ord);
        lines:=array_append(lines,'   A favor: '||value);
      end if;
      if jsonb_array_length(item->'evidenciaEnContra')>0 then
        select string_agg(v,'; ' order by ord) into value from jsonb_array_elements_text(item->'evidenciaEnContra') with ordinality as x(v,ord);
        lines:=array_append(lines,'   En contra / datos faltantes: '||value);
      end if;
      parts:=array_append(parts,array_to_string(lines,E'\n'));
    end loop;
    return array_to_string(parts,E'\n\n');
  end if;
  if k='datosClinicosEstructurados' then
    foreach field in array array['motivoConsulta','sintomas','alergias','medicacionActual','antecedentesPersonales','antecedentesFamiliares','antecedentesQuirurgicos','habitosToxicos'] loop
      item:=sd->field; label:=labels->>field;
      if item->>'estado'='no_informado' then value:=missing;
      elsif item->>'estado'='negado_explicitamente' then value:='negado explícitamente por el paciente';
      elsif jsonb_typeof(item->'valor')='array' then
        select string_agg(v,'; ' order by ord) into value from jsonb_array_elements_text(item->'valor') with ordinality as x(v,ord);
        value:=coalesce(nullif(value,''),'—');
      else value:=coalesce(nullif(item->>'valor',''),'—'); end if;
      lines:=array_append(lines,label||': '||value);
    end loop;
    item:=sd->'signosVitales';
    if item->>'estado'='informado' then
      foreach field in array array['temperatura','frecuenciaCardiaca','presionArterial','saturacionOxigeno'] loop
        if coalesce(item->'valor'->>field,'')<>'' then parts:=array_append(parts,(labels->>field)||': '||(item->'valor'->>field)); end if;
      end loop;
      value:=coalesce(nullif(array_to_string(parts,'; '),''),'—');
    elsif item->>'estado'='negado_explicitamente' then value:='referidos como no tomados durante la consulta';
    else value:=missing; end if;
    lines:=array_append(lines,'Signos vitales: '||value);
    item:=sd->'datosContextuales';
    lines:=array_append(lines,case when coalesce(item->>'edadMencionada','') <>'' then 'Edad mencionada: '||(item->>'edadMencionada') else 'Edad: '||missing end);
    lines:=array_append(lines,case when coalesce(item->>'generoMencionado','')<>'' then 'Género mencionado: '||(item->>'generoMencionado') else 'Género: '||missing end);
    lines:=array_append(lines,'Embarazo: '||case item->>'embarazoMencionado' when 'informado' then 'mencionado en la consulta' when 'negado_explicitamente' then 'negado explícitamente por el paciente' else missing end);
    return array_to_string(lines,E'\n');
  end if;
  return null;
end $$;
revoke all on function public.ux04b_original_text(text,jsonb) from public, anon, authenticated, service_role;

-- Única superficie clínica de escritura. SECURITY DEFINER acotado: no SQL
-- dinámico, search_path vacío, identidad auth.uid(), médico activo y propietario
-- verificados ANTES de leer contenido. Tablas sin grants de escritura ni admin.
create function public.ux04b_review(p_id uuid, p_request jsonb default '{"kind":"read"}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.consultations%rowtype; r public.partial_reviews%rowtype;
  cycle public.partial_review_cycles%rowtype; t timestamptz; ref text;
  kind text := p_request->>'kind'; op uuid; expected integer; gen uuid;
  v_content jsonb; allowed text[]; outcome text;
begin
  if auth.uid() is null then return '{"status":401}'::jsonb; end if;
  -- Lock compartido con baja: una desactivación concurrente no pasa inadvertida.
  perform 1 from public.doctors where id = auth.uid() and deactivated_at is null for share;
  if not found then return '{"status":403}'::jsonb; end if;
  select * into c from public.consultations where id = p_id and doctor_id = auth.uid() for update;
  if not found then return '{"status":404}'::jsonb; end if;
  if not public.ux04b_available() then return '{"status":503,"code":"disabled"}'::jsonb; end if;
  if not public.ux04b_analysis_valid(c.ai_output) then return '{"status":409}'::jsonb; end if;
  t := clock_timestamp();
  ref := encode(sha256(convert_to(c.ai_output::text, 'UTF8')), 'hex');
  select * into cycle from public.partial_review_cycles where consultation_id = p_id;
  select * into r from public.partial_reviews where consultation_id = p_id;
  if r.consultation_id is not null and t >= r.expires_at then
    delete from public.partial_reviews where consultation_id = p_id;
    update public.partial_review_cycles set state = 'expired', closed_at = t where consultation_id = p_id
      returning * into cycle;
    insert into public.audit_logs(consultation_id,actor_id,action,after)
      values(p_id,auth.uid(),'partial_review_expired',jsonb_build_object('generation',cycle.generation,'version',cycle.version));
    r := null;
  end if;
  if jsonb_typeof(p_request) is distinct from 'object' then return '{"status":400}'::jsonb; end if;
  if kind = 'read' then allowed := array['kind'];
  elsif kind = 'create' then allowed := array['kind','operationId','previousGeneration','originalRef','content'];
  elsif kind = 'save' then allowed := array['kind','operationId','generation','version','originalRef','content'];
  elsif kind = 'discard' then allowed := array['kind','operationId','generation','version','originalRef'];
  else return '{"status":400}'::jsonb; end if;
  if p_request - allowed <> '{}'::jsonb or not p_request ?& allowed then return '{"status":400}'::jsonb; end if;
  if kind <> 'read' then
    if c.status <> 'ai_generated' then return '{"status":409}'::jsonb; end if;
    begin
      op := (p_request->>'operationId')::uuid;
      if kind <> 'create' then
        gen := (p_request->>'generation')::uuid;
        expected := (p_request->>'version')::integer;
        if jsonb_typeof(p_request->'version') <> 'number' or expected < 1 then return '{"status":400}'::jsonb; end if;
      end if;
    exception when others then return '{"status":400}'::jsonb; end;
    if op is null or (kind <> 'create' and (gen is null or expected is null)) then return '{"status":400}'::jsonb; end if;
    if p_request->>'originalRef' is distinct from ref then return '{"status":409}'::jsonb; end if;
    if kind in ('create','save') then
      v_content := p_request->'content';
      if not public.ux04b_content_valid(v_content) then return '{"status":400}'::jsonb; end if;
      select jsonb_set(v_content, '{sections}', coalesce(jsonb_agg(case when value->'editedText'->>'kind'='text' and value->'editedText'->>'value'<>'' and value->'editedText'->>'value'=public.ux04b_original_text(value->>'sectionKey',c.ai_output) then jsonb_set(value,'{editedText}','{"kind":"original"}') else value end order by value->>'sectionKey'),'[]'::jsonb))
        into v_content from jsonb_array_elements(v_content->'sections');
    end if;
    -- Solo la última operación es reconocible. Sin historial ni hash del borrador.
    if r.operation_id = op then
      if r.operation_kind <> kind or r.content <> v_content
        or (kind = 'save' and (cycle.generation <> gen or r.operation_version <> expected))
        then return '{"status":409}'::jsonb; end if;
    elsif kind = 'create' then
      if cycle.state = 'active' or (p_request->>'previousGeneration') is distinct from cycle.generation::text
        then return '{"status":409}'::jsonb; end if;
      -- Reinicio explícito siempre vacío; nunca arrastra el contenido de un ciclo cerrado.
      if cycle.generation is not null and v_content <> '{"schemaVersion":"partial-review.v1","sections":[],"validationNotes":""}'::jsonb
        then return '{"status":400}'::jsonb; end if;
      insert into public.partial_review_cycles values(p_id,gen_random_uuid(),1,'active',null)
        on conflict (consultation_id) do update set generation=excluded.generation,version=1,state='active',closed_at=null
        returning * into cycle;
      insert into public.partial_reviews values(p_id,auth.uid(),v_content,ref,op,'create',0,t,t,t+interval '7 days') returning * into r;
      outcome := 'created';
    else
      if cycle.state is distinct from 'active' or cycle.generation is distinct from gen
        or cycle.version is distinct from expected or r.original_ref is distinct from ref
        then return '{"status":409}'::jsonb; end if;
      if kind = 'discard' then
        delete from public.partial_reviews where consultation_id = p_id;
        update public.partial_review_cycles set state='discarded',closed_at=t where consultation_id=p_id returning * into cycle;
        r := null; outcome := 'discarded';
      else
        if r.content <> v_content then
          update public.partial_review_cycles set version=version+1 where consultation_id=p_id returning * into cycle;
          r.last_content_change_at := t;
          r.expires_at := least(r.created_at+interval '30 days',t+interval '7 days');
          outcome := 'saved';
        end if;
        update public.partial_reviews set content=v_content,operation_id=op,operation_kind='save',
          operation_version=expected,last_content_change_at=r.last_content_change_at,expires_at=r.expires_at
          where consultation_id=p_id returning * into r;
      end if;
    end if;
    if outcome is not null then
      insert into public.audit_logs(consultation_id,actor_id,action,after)
        values(p_id,auth.uid(),'partial_review_'||outcome,jsonb_build_object('generation',cycle.generation,'version',cycle.version));
    end if;
  end if;
  return jsonb_build_object('status',200,'state',case when c.status='validated' then 'validated' else coalesce(cycle.state,'empty') end,
    'generation',cycle.generation,'version',coalesce(cycle.version,0),'originalRef',ref,
    'operationId',r.operation_id,'expiresAt',r.expires_at,'savedAt',r.last_content_change_at,
    'serverNow',t,'content',r.content,'analysis',c.ai_output);
end $$;
revoke all on function public.ux04b_review(uuid,jsonb) from public, anon, service_role;
grant execute on function public.ux04b_review(uuid,jsonb) to authenticated;

-- Purga disponible para un operador DB; sin grant clínico y SIN job instalado.
-- Mismo orden de bloqueo que lectura, guardado, descarte y validación.
create function public.ux04b_purge() returns integer
language plpgsql security definer set search_path = '' as $$
declare target uuid; n integer := 0; cyc public.partial_review_cycles%rowtype;
begin
  for target in select consultation_id from public.partial_reviews where expires_at <= clock_timestamp() order by consultation_id loop
    perform 1 from public.consultations where id=target for update;
    delete from public.partial_reviews where consultation_id=target and expires_at <= clock_timestamp();
    if found then
      update public.partial_review_cycles set state='expired',closed_at=clock_timestamp() where consultation_id=target returning * into cyc;
      insert into public.audit_logs(consultation_id,actor_id,action,after)
        select target,doctor_id,'partial_review_purged',jsonb_build_object('generation',cyc.generation,'version',cyc.version)
        from public.consultations where id=target;
      n := n+1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.ux04b_purge() from public, anon, authenticated, service_role;

-- Misma semántica de String.trim()/Zod para texto final; btrim simple no quita
-- saltos de línea, tabulaciones ni espacios Unicode del editor.
create function public.ux04b_trim(v text) returns text
language sql immutable set search_path = '' as $$
  select btrim(v, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
$$;
revoke all on function public.ux04b_trim(text) from public, anon, authenticated, service_role;

-- Cierre final: las comprobaciones clínicas de Zod siguen en el servidor Next.
-- La RPC vuelve a comprobar nueve decisiones, originales y metadata para que
-- una invocación directa no pueda introducir originales del cliente.
create function public.ux04b_validate(p_id uuid, p_token jsonb, p_output jsonb) returns jsonb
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
  if jsonb_typeof(p_output) is distinct from 'object'
    or p_output - array['sourceAiMetadata','sections','validationNotes','validatedByDoctorAt','validationVersion'] <> '{}'::jsonb
    or not p_output ?& array['sourceAiMetadata','sections','validatedByDoctorAt','validationVersion']
    or p_output->>'validationVersion' <> 'clinical-validation.v1'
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
    validation_notes=nullif(p_output->>'validationNotes',''),validated_at=stamp,last_activity_at=stamp where id=p_id;
  select jsonb_object_agg(action,n) into counts from (
    select action,count(*) n from jsonb_to_recordset(p_output->'sections') as x(action text) group by action
  ) a;
  insert into public.audit_logs(consultation_id,actor_id,action,before,after) values
    (p_id,auth.uid(),'clinical_analysis_validated','{"status":"ai_generated"}',jsonb_build_object('status','validated','sections',counts,'validationVersion','clinical-validation.v1')),
    (p_id,auth.uid(),'partial_review_validated',null,jsonb_build_object('generation',cyc.generation,'version',cyc.version));
  insert into public.audit_logs(consultation_id,actor_id,action,before,after)
    select p_id,auth.uid(),'clinical_section_validated',jsonb_build_object('sectionKey',value->>'sectionKey','action','ai_generated'),
      jsonb_build_object('sectionKey',value->>'sectionKey','action',value->>'action') from jsonb_array_elements(p_output->'sections');
  return '{"status":200}'::jsonb;
end $$;
revoke all on function public.ux04b_validate(uuid,jsonb,jsonb) from public, anon, service_role;
grant execute on function public.ux04b_validate(uuid,jsonb,jsonb) to authenticated;

-- Los updates existentes adquieren el mismo row lock. Con activación vigente no
-- pueden saltar el cierre del parcial ni modificar el original de una revisión.
create function public.ux04b_consultation_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.partial_review_cycles where consultation_id=old.id) then
    if old.status='ai_generated' and new.status not in ('ai_generated','validated') then raise exception using message='Conflicto de revisión',errcode='P0001'; end if;
    if new.ai_output is distinct from old.ai_output then raise exception using message='Conflicto de revisión',errcode='P0001'; end if;
    if old.status='validated' and (new.status is distinct from old.status or new.doctor_validated_output is distinct from old.doctor_validated_output)
      then raise exception using message='Conflicto de revisión',errcode='P0001'; end if;
  end if;
  if new.status='validated' and old.status<>'validated' and (public.ux04b_available()
    or exists(select 1 from public.partial_review_cycles where consultation_id=old.id and state='active')) then
    if exists(select 1 from public.partial_reviews where consultation_id=old.id)
      or not exists(select 1 from public.partial_review_cycles where consultation_id=old.id and state='validated')
      then raise exception using message='Se requiere cierre de revisión',errcode='P0001'; end if;
  end if;
  return new;
end $$;
revoke all on function public.ux04b_consultation_guard() from public, anon, authenticated, service_role;
create trigger ux04b_consultation_guard before update on public.consultations for each row execute function public.ux04b_consultation_guard();
