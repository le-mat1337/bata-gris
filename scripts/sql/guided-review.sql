-- Render and validation of guided documents. Contracts/labels injected by generator.
create table public.guided_review_activation(singleton boolean primary key default true check(singleton), enabled boolean not null default false);
insert into public.guided_review_activation values(true,false);
alter table public.guided_review_activation enable row level security;
revoke all on public.guided_review_activation from public,anon,authenticated,service_role;
create function public.guided_review_available() returns boolean language sql stable security definer set search_path='' as $$ select coalesce((select enabled from public.guided_review_activation where singleton),false) and public.ux04b_available(); $$;
revoke all on function public.guided_review_available() from public,anon,service_role;
grant execute on function public.guided_review_available() to authenticated;

create function public.guided_field_text(f jsonb) returns text language plpgsql immutable set search_path='' as $$
declare v jsonb:=f->'valor'; pair jsonb; lines text[]:='{}';
begin
 if f->>'estado'<>'informado' then return case when f->>'estado'='negado_explicitamente' then 'Negado explícitamente' else 'No informado' end; end if;
 if jsonb_typeof(v)='array' then return coalesce((select string_agg(x,E'; ' order by n) from jsonb_array_elements_text(v) with ordinality as t(x,n)),''); end if;
 if jsonb_typeof(v)='object' then
  for pair in select value from jsonb_array_elements(@VITAL_LABELS@) loop
   if coalesce(v->>(pair->>0),'')<>'' then lines:=array_append(lines,(pair->>1)||': '||(v->>(pair->>0))); end if;
  end loop;return array_to_string(lines,'; ');
 end if;
 return coalesce(f->>'valor','');
end $$;
create function public.guided_row_text(r jsonb) returns text language sql immutable set search_path='' as $$
 select (r->>'text') || case when r->>'decision'='keep' then '' else ' — ' ||
 (case r->>'decision' when 'exclude' then 'Excluir' when 'pending' then 'Pendiente' when 'answered' then 'Respondida' when 'clarified' then 'Aclarada durante la consulta' when 'not_applicable' then 'No corresponde' end) || case when r->>'reason'<>'' then ': '||(r->>'reason') else '' end end || case when r->'source'='null'::jsonb then ' (Añadido por el médico)' else '' end;
$$;
create function public.guided_text_untrimmed(g jsonb,ai jsonb) returns text language plpgsql immutable set search_path='' as $$
declare k text:=g->>'sectionKey'; d jsonb:=g->'data'; r jsonb; pair jsonb; lines text[]:='{}'; line text;
begin
 if k='resumenClinico' then return public.ux04b_trim(g->>'text'); end if;
 if k='disclaimer' then return (ai->'analysis'->>'disclaimer')||case when public.ux04b_trim(g->>'observation')<>'' then E'\nObservación del médico: '||public.ux04b_trim(g->>'observation') else '' end; end if;
 if k='datosClinicosEstructurados' then
  for pair in select value from jsonb_array_elements(@FIELD_LABELS@) loop lines:=array_append(lines,(pair->>1)||': '||public.guided_field_text(d->(pair->>0))); end loop;
  lines:=array_append(lines,'Signos vitales: '||public.guided_field_text(d->'signosVitales'));
  lines:=array_append(lines,'Edad mencionada: '||coalesce(nullif(d->'datosContextuales'->>'edadMencionada',''),'No informada'));
  lines:=array_append(lines,'Género mencionado: '||coalesce(nullif(d->'datosContextuales'->>'generoMencionado',''),'No informado'));
  lines:=array_append(lines,'Embarazo: '||public.guided_field_text(jsonb_build_object('estado',d->'datosContextuales'->>'embarazoMencionado','valor','Mencionado en la consulta')));
  return array_to_string(lines,E'\n');
 end if;
 if k='triage' then
  for r in select value from jsonb_array_elements(g->'alerts') loop lines:=array_append(lines,public.guided_row_text(r)); end loop;
  return public.ux04b_trim('Clasificación revisada: '||(g->>'level')||' ('||array_position(array['bajo','moderado','alto','emergencia'],g->>'level')||E'/4)\nFundamento: '||(g->>'fundamento')||E'\n'||array_to_string(lines,E'\n'));
 end if;
 for r in select value from jsonb_array_elements(g->'items') loop
  line:=public.guided_row_text(r);
  if k='diagnosticosDiferenciales' and r->>'decision'<>'exclude' then
   line:=line||E'\nProbabilidad: '||(r->>'probability')||E'\nFundamento: '||(r->>'fundamento')||E'\nA favor: '||coalesce((select string_agg(t,E'; ' order by n) from jsonb_array_elements_text(r->'favor') with ordinality as x(t,n)),'')||E'\nEn contra: '||coalesce((select string_agg(t,E'; ' order by n) from jsonb_array_elements_text(r->'contra') with ordinality as x(t,n)),'');
  end if;
  lines:=array_append(lines,line);
 end loop;
 if cardinality(lines)=0 then return case when k='diagnosticosDiferenciales' then 'Sin hipótesis diferenciales añadidas por el médico.' else 'Sin elementos propuestos; revisado por el médico.' end; end if;
 return array_to_string(lines,case when k='diagnosticosDiferenciales' then E'\n\n' else E'\n' end);
end $$;
create function public.guided_text(g jsonb,ai jsonb) returns text language sql immutable set search_path='' as $$ select public.ux04b_trim(public.guided_text_untrimmed(g,ai)); $$;
create function public.guided_valid(g jsonb, ai jsonb default null, pending boolean default true) returns boolean language plpgsql immutable set search_path='' as $$
declare k text:=g->>'sectionKey'; rows jsonb:=coalesce(g->'items',g->'alerts','[]'); r jsonb; f jsonb; source_count int; idx int; allowed text[];
begin
 if not public.ux04b_matches_contract(g,@GUIDED_CONTRACT@) then return false; end if;
 if (select count(distinct x->>'id') from jsonb_array_elements(rows) x)<>jsonb_array_length(rows) then return false; end if;
 if ai is not null then
  source_count:=case when k='triage' then jsonb_array_length(ai->'analysis'->'triage'->'redFlags') when g ? 'items' then jsonb_array_length(ai->'analysis'->k) else 0 end;
  for idx in 0..source_count-1 loop if (select count(*) from jsonb_array_elements(rows) x where x->'source'=to_jsonb(idx))<>1 then return false; end if; end loop;
  for r in select value from jsonb_array_elements(rows) loop
   if r->'source'='null'::jsonb then
    if (r->>'id') !~ '^[0-9a-f-]{36}$' then return false; end if;
   elsif (r->>'source')::int >=source_count or r->>'id'<>'source-'||(r->>'source') then return false; end if;
  end loop;
 end if;
 if pending then return true; end if;
 if k='resumenClinico' and (g ? 'fragment' or length(public.ux04b_trim(g->>'text'))=0) then return false; end if;
 if k='triage' and length(public.ux04b_trim(g->>'fundamento'))=0 then return false; end if;
 if k='datosClinicosEstructurados' then
  for f in select value from jsonb_each(g->'data') where key<>'datosContextuales' loop
   if f->>'estado'='informado' then
    if jsonb_typeof(f->'valor')='string' and public.ux04b_trim(f->>'valor')='' then return false; end if;
    if jsonb_typeof(f->'valor')='array' and (jsonb_array_length(f->'valor')=0 or exists(select 1 from jsonb_array_elements_text(f->'valor') t where public.ux04b_trim(t)='')) then return false; end if;
    if jsonb_typeof(f->'valor')='object' and not exists(select 1 from jsonb_each_text(f->'valor') t where public.ux04b_trim(t.value)<>'') then return false; end if;
   end if;
  end loop;
 end if;
 allowed:=case when k='preguntasFaltantes' then array['pending','answered','not_applicable'] when k='limitaciones' then array['keep','clarified','not_applicable'] else array['keep','exclude'] end;
 for r in select value from jsonb_array_elements(rows) loop
  if public.ux04b_trim(r->>'text')='' or not r->>'decision'=any(allowed) then return false; end if;
  if r->>'decision' not in ('keep','pending') and public.ux04b_trim(r->>'reason')='' then return false; end if;
  if k='diagnosticosDiferenciales' and r->>'decision'<>'exclude' and (r->>'probability' not in ('baja','media','alta') or public.ux04b_trim(r->>'fundamento')='' or exists(select 1 from jsonb_array_elements_text((r->'favor')||(r->'contra')) t where public.ux04b_trim(t)='')) then return false; end if;
 end loop;
 if g ? 'items' and jsonb_array_length(rows)>0 and not exists(select 1 from jsonb_array_elements(rows) x where x->>'decision'<>'exclude') then return false; end if;
 return ai is null or length(public.guided_text(g,ai)) between 1 and 20000;
exception when others then return false;
end $$;
