-- El alta breve admite el mismo género registrado en la ficha completa.
-- Las identidades sin este dato conservan el valor No informado de register_patient.
create or replace function public.voice_identity_valid(v jsonb) returns boolean language plpgsql stable set search_path='' as $$
begin
 if jsonb_typeof(v)<>'object' or not v ?& array['first_name','last_name','full_name','no_last_name','dni','document_type','document_country','birth_date'] or v-array['first_name','last_name','full_name','no_last_name','dni','document_type','document_country','birth_date','gender']<>'{}'::jsonb then return false; end if;
 if v ? 'gender' and (jsonb_typeof(v->'gender')<>'string' or v->>'gender' not in ('female','male','non_binary','other','unknown')) then return false; end if;
 if jsonb_typeof(v->'first_name')<>'string' or length(btrim(v->>'first_name')) not between 1 and 150 or jsonb_typeof(v->'no_last_name')<>'boolean' then return false; end if;
 if (v->>'no_last_name')::boolean then
  if v->'last_name'<>'null'::jsonb then return false; end if;
 else
  if coalesce(length(btrim(v->>'last_name')),0) not between 1 and 150 then return false; end if;
 end if;
 if v->>'full_name' is distinct from concat_ws(' ',v->>'first_name',v->>'last_name') then return false; end if;
 if v->>'dni' is null and v->>'birth_date' is null then return false; end if;
 if v->>'birth_date' is not null and ((v->>'birth_date')::date>current_date or (v->>'birth_date')::date<current_date-interval '130 years') then return false; end if;
 if v->>'document_type' not in ('dni','passport','other') then return false; end if;
 if v->>'dni' is not null then
  if coalesce(v->>'document_country','') !~ '^[A-Z]{2}$' then return false; end if;
  if v->>'document_type'='dni' and v->>'document_country'='AR' then
   if v->>'dni' !~ '^[0-9]{7,8}$' then return false; end if;
  elsif v->>'dni' !~ '^[[:alnum:]]{3,30}$' then return false; end if;
 end if;
 return true;
exception when others then return false;
end $$;
revoke all on function public.voice_identity_valid(jsonb) from public,anon,authenticated,service_role;
