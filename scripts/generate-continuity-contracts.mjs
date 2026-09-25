import fs from 'node:fs'
import {load,contract} from './lib/load-ts.mjs'
const c=load('lib/clinical/contracts.ts'), a=load('lib/schemas/clinical-analysis.ts')
const original=fs.readFileSync('supabase/migrations/202609230001_clinical_result.sql','utf8')
let matcher=original.slice(original.indexOf('create or replace function'),original.indexOf('create function public.clinical_result_valid'))
matcher=matcher.replace("elsif spec->>'type'='string' then",()=>`elsif spec->>'type'='number' then
    if spec ? 'min' and (v#>>'{}')::numeric < (spec->>'min')::numeric then return false; end if;
    if coalesce((spec->>'minExclusive')::boolean,false) and (v#>>'{}')::numeric = (spec->>'min')::numeric then return false; end if;
    if coalesce((spec->>'integer')::boolean,false) and trunc((v#>>'{}')::numeric)<>(v#>>'{}')::numeric then return false; end if;
  elsif spec->>'type'='string' then
    if spec ? 'trim' then v:=to_jsonb(public.ux04b_trim(v#>>'{}')); end if;
    if spec ? 'pattern' and (v#>>'{}') !~ (spec->>'pattern') then return false; end if;
    if spec ? 'email' and (v#>>'{}') !~* '^(?![.])(?!.*[.][.])([A-Z0-9_''+.-]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*[.])+[A-Z]{2,}$' then return false; end if;
    if spec ? 'datetime' then
      if (v#>>'{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?(Z|[+-][0-9]{2}:?[0-9]{2})$' then return false; end if;
      perform (v#>>'{}')::timestamptz;
    end if;`)
let sql='-- Generated strict structural contracts; semantic refinements enforced by RPCs.\n'+matcher
for(const [name,schema] of [['clinical_context_request_valid',c.contextRequestSchema],['clinical_command_valid',c.clinicalCommandSchema],['ux04b_analysis_valid',a.clinicalAnalysisSchema]])sql+=`create or replace function public.${name}(v jsonb) returns boolean language sql immutable set search_path='' as $$\n select public.ux04b_matches_contract(v, '${JSON.stringify(contract(schema)).replaceAll("'","''")}'::jsonb);\n$$;\nrevoke all on function public.${name}(jsonb) from public,anon,authenticated,service_role;\n`
sql+=`create or replace function public.clinical_date_valid(v text) returns boolean language plpgsql immutable set search_path='' as $$
begin return v ~ '^\\d{4}-\\d{2}-\\d{2}$' and to_char(v::date,'YYYY-MM-DD')=v; exception when others then return false; end $$;
revoke all on function public.clinical_date_valid(text) from public,anon,authenticated,service_role;
`
const m=load('lib/schemas/medical-result.ts'), p=load('lib/schemas/partial-review.ts')
sql+=`create or replace function public.clinical_result_valid(v jsonb,pending boolean default false) returns boolean language sql immutable set search_path='' as $$
 select (pending and v='null'::jsonb) or public.ux04b_matches_contract(v,case when pending then '${JSON.stringify(contract(p.partialMedicalResultSchema))}'::jsonb else '${JSON.stringify(contract(m.medicalResultSchema))}'::jsonb end);
$$;
`
fs.writeFileSync('supabase/migrations/202609230007_continuity_contracts.sql',sql)
