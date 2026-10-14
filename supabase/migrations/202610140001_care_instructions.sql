-- CU-02. Additive, personal circle permissions; no clinical/staff policy changes.
begin;
create table public.care_instruction_contracts(name text primary key, schema json not null);
alter table public.care_instruction_contracts enable row level security;
revoke all on public.care_instruction_contracts from public,anon,authenticated,service_role;

create function public.care_instruction_access(p_circle uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select public.care_account_enabled(auth.uid()) and exists(
  select 1 from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id
  join public.care_circles c on c.id=m.circle_id join public.hospitals h on h.id=c.hospital_id
  where m.circle_id=p_circle and m.user_id=auth.uid() and m.revoked_at is null and h.active);
$$;
create function public.care_instruction_valid(p_name text,p_value jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select extensions.jsonb_matches_schema(schema,p_value) from public.care_instruction_contracts where name=p_name),false);
$$;
create function public.care_instruction_content_valid(d jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare m jsonb:=d->'medication'; s date; e date; n integer; v text;
begin
 foreach v in array array[d->>'indicationDate',m->>'startDate',m->>'endDate'] loop
  if v is not null and (v::date::text<>v or v<'1900-01-01' or v>'2199-12-31') then return false; end if;
 end loop;
 if d->>'kind'='general' then
  return coalesce(char_length(btrim(d->>'receivedText'))>0,false) and m='null'::jsonb and d->'note'='null'::jsonb;
 end if;
 if m is null or m='null'::jsonb or btrim(m->>'name')='' then return false; end if;
 if m->>'frequency'='custom' then
  if coalesce(btrim(m->>'customFrequency'),'')='' then return false; end if;
 elsif m->>'customFrequency' is not null then return false; end if;
 s:=(m->>'startDate')::date; e:=(m->>'endDate')::date; n:=(m->>'durationDays')::integer;
 if s is not null and e is not null and (e<s or n is distinct from (e-s+1)) then return false; end if;
 if s is not null and n is not null and e is distinct from s+n-1 then return false; end if;
 if ((n is not null or e is not null) is distinct from (m->>'durationBasis' is not null))
  or (m->>'durationBasis'='days' and n is null) or (m->>'durationBasis'='end' and e is null) then return false; end if;
 return true;
exception when others then return false;
end $$;

create table public.care_instructions(
 id uuid primary key, circle_id uuid not null references public.care_circles(id),
 kind text not null check(kind in ('medication','general')), origin text not null default 'manual_family' check(origin='manual_family'),
 version integer not null check(version>=1), created_by uuid not null references auth.users(id),
 created_name text not null, created_at timestamptz not null default now(), unique(id,circle_id)
);
create table public.care_instruction_attachments(
 id uuid primary key, circle_id uuid not null references public.care_circles(id), instruction_id uuid not null,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 name text not null check(char_length(name) between 1 and 180),
 mime text not null check(mime in ('image/jpeg','image/png','application/pdf')),
 size integer not null check(size between 1 and 3145728), sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 path text not null unique, expires_at timestamptz not null default now()+interval '24 hours',
 attached boolean not null default false, cleaned boolean not null default false
);
create table public.care_instruction_revisions(
 instruction_id uuid not null, circle_id uuid not null, version integer not null,
 snapshot jsonb not null, attachment_id uuid references public.care_instruction_attachments(id),
 primary key(instruction_id,version), foreign key(instruction_id,circle_id) references public.care_instructions(id,circle_id)
);
create table public.care_instruction_operations(
 actor_id uuid not null references auth.users(id), operation_id uuid not null,
 circle_id uuid not null references public.care_circles(id), instruction_id uuid not null references public.care_instructions(id),
 version integer not null, request_hash text not null, created_at timestamptz not null default now(),
 primary key(actor_id,operation_id)
);
create table public.care_instruction_audit(
 id bigint generated always as identity primary key, actor_id uuid not null references auth.users(id),
 circle_id uuid not null references public.care_circles(id), instruction_id uuid not null references public.care_instructions(id),
 version integer not null, action text not null, created_at timestamptz not null default now()
);
create index care_instruction_circle on public.care_instructions(circle_id,created_at,id);
create index care_instruction_attachment_pending on public.care_instruction_attachments(circle_id,expires_at) where not attached and not cleaned;

alter table public.care_instructions enable row level security;
alter table public.care_instruction_revisions enable row level security;
alter table public.care_instruction_attachments enable row level security;
alter table public.care_instruction_operations enable row level security;
alter table public.care_instruction_audit enable row level security;
revoke all on public.care_instructions,public.care_instruction_revisions,public.care_instruction_attachments,
 public.care_instruction_operations,public.care_instruction_audit from public,anon,authenticated,service_role;
revoke all on sequence public.care_instruction_audit_id_seq from public,anon,authenticated,service_role;
grant select on public.care_instructions,public.care_instruction_revisions to authenticated;
create policy care_instruction_read on public.care_instructions for select to authenticated using(public.care_instruction_access(circle_id));
create policy care_instruction_revision_read on public.care_instruction_revisions for select to authenticated using(public.care_instruction_access(circle_id));

create function public.care_instruction_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='care_instructions' and tg_op='UPDATE' then
  if (to_jsonb(new)-'version') is distinct from (to_jsonb(old)-'version') or new.version<>old.version+1 then
   raise exception 'Immutable instruction identity' using errcode='23514';
  end if;
  return new;
 end if;
 raise exception 'Immutable care history' using errcode='23514';
end $$;
create trigger care_instruction_identity before update or delete on public.care_instructions for each row execute function public.care_instruction_immutable();
create trigger care_revision_immutable before update or delete on public.care_instruction_revisions for each row execute function public.care_instruction_immutable();

create function public.care_instruction_json(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',i.id,'circleId',i.circle_id,'origin',i.origin,
 'creator',jsonb_build_object('id',i.created_by,'name',i.created_name,'at',i.created_at),'current',r.snapshot)
 from public.care_instructions i join public.care_instruction_revisions r on r.instruction_id=i.id and r.version=i.version
 where i.id=p_id and public.care_instruction_access(i.circle_id);
$$;
create function public.care_instruction_read(p_circle uuid,p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 if p_id is null then
  return jsonb_build_object('instructions',coalesce((select jsonb_agg(public.care_instruction_json(id) order by created_at desc,id)
   from public.care_instructions where circle_id=p_circle),'[]'::jsonb));
 end if;
 select public.care_instruction_json(id) into result from public.care_instructions where id=p_id and circle_id=p_circle;
 if result is null then return null; end if;
 return result||jsonb_build_object('revisions',(select jsonb_agg(snapshot order by version desc)
  from public.care_instruction_revisions where instruction_id=p_id));
end $$;
create function public.care_instruction_operation(p_circle uuid,p_operation uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.care_instruction_operations;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 select * into o from public.care_instruction_operations where actor_id=auth.uid() and operation_id=p_operation and circle_id=p_circle;
 if not found then return '{"status":200,"pending":true}'; end if;
 return jsonb_build_object('status',200,'instructionId',o.instruction_id,'version',o.version,'replayed',true);
end $$;

create function public.care_instruction_command(p_circle uuid,p_command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); op uuid; iid uuid; expected integer; act text; rh text; prior public.care_instruction_operations;
 i public.care_instructions; old jsonb; content jsonb; state text; author jsonb; note_author jsonb; att jsonb;
 aid uuid; a public.care_instruction_attachments; ver integer; sn jsonb; nm text;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if not public.care_instruction_valid('command',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 op:=(p_command->>'operationId')::uuid; iid:=(p_command->>'instructionId')::uuid;
 expected:=(p_command->>'expectedVersion')::integer; act:=p_command->>'action';
 rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 -- Same circle lock as CU-01 revocation. Recheck after locking, before replay too.
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=p_circle) and active for share;
 perform 1 from auth.users where id=uid for share;
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,2));
 select * into prior from public.care_instruction_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.circle_id<>p_circle or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return jsonb_build_object('status',200,'instructionId',prior.instruction_id,'version',prior.version,'replayed',true);
 end if;
 select * into i from public.care_instructions where id=iid for update;
 if found and i.circle_id<>p_circle then return '{"status":404,"code":"unavailable"}'; end if;
 if act='create' then
  if expected<>0 then return '{"status":400,"code":"invalid"}'; end if;
  if i.id is not null then return '{"status":409,"code":"version_conflict"}'; end if;
  state:='active'; ver:=1;
 else
  if i.id is null then return '{"status":404,"code":"unavailable"}'; end if;
  if i.version<>expected then return '{"status":409,"code":"version_conflict"}'; end if;
  select snapshot into old from public.care_instruction_revisions where instruction_id=iid and version=i.version;
  state:=old->>'state'; ver:=i.version+1;
  if state='archived' then return '{"status":409,"code":"archived"}'; end if;
 end if;
 if act in ('create','correct') then
  content:=p_command->'content';
  if content='null'::jsonb or not public.care_instruction_content_valid(content) or p_command->>'reason' is not null
   or (act='correct' and content->>'kind'<>i.kind) then return '{"status":400,"code":"invalid"}'; end if;
  aid:=(p_command->>'attachmentId')::uuid;
  if aid is not null then
   select * into a from public.care_instruction_attachments where id=aid and circle_id=p_circle and instruction_id=iid for update;
   if a.id is null or (not a.attached and (a.created_by<>uid or a.expires_at<=now() or a.cleaned))
    or not exists(select 1 from storage.objects where bucket_id='care-instruction-files' and name=a.path
     and (metadata->>'size')::bigint=a.size and metadata->>'mimetype'=a.mime)
   then return '{"status":409,"code":"attachment_unavailable"}'; end if;
   att:=jsonb_build_object('id',a.id,'name',a.name,'mime',a.mime,'size',a.size);
  end if;
 else
  if p_command->'content'<>'null'::jsonb or p_command->>'attachmentId' is not null or coalesce(btrim(p_command->>'reason'),'')=''
   then return '{"status":400,"code":"invalid"}'; end if;
  content:=old->'content'; att:=old->'attachment'; aid:=(att->>'id')::uuid;
  if act='suspend' and state='active' then state:='suspended';
  elsif act='resume' and state='suspended' then state:='active';
  elsif act='archive' then state:='archived';
  else return '{"status":409,"code":"state_conflict"}'; end if;
 end if;
 select name into nm from public.care_profiles where user_id=uid;
 author:=jsonb_build_object('id',uid,'name',nm,'at',now());
 if content->>'note' is not null then
  note_author:=case when old is not null and content->'note' is not distinct from old->'content'->'note'
   then old->'noteAuthor' else author end;
 end if;
 sn:=jsonb_build_object('version',ver,'content',content,'state',state,'action',act,'reason',p_command->'reason',
  'reviewer',author,'noteAuthor',note_author,'attachment',att);
 if act='create' then
  insert into public.care_instructions(id,circle_id,kind,version,created_by,created_name) values(iid,p_circle,content->>'kind',ver,uid,nm);
 else update public.care_instructions set version=ver where id=iid; end if;
 insert into public.care_instruction_revisions(instruction_id,circle_id,version,snapshot,attachment_id) values(iid,p_circle,ver,sn,aid);
 if aid is not null then update public.care_instruction_attachments set attached=true where id=aid; end if;
 insert into public.care_instruction_operations(actor_id,operation_id,circle_id,instruction_id,version,request_hash) values(uid,op,p_circle,iid,ver,rh);
 insert into public.care_instruction_audit(actor_id,circle_id,instruction_id,version,action) values(uid,p_circle,iid,ver,act);
 return jsonb_build_object('status',200,'instructionId',iid,'version',ver,'replayed',false);
end $$;

-- A staged object cannot overwrite a referenced object or change its owner.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('care-instruction-files','care-instruction-files',false,3145728,array['image/jpeg','image/png','application/pdf']);
create function public.care_attachment_allowed(p_path text,p_action text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.care_instruction_attachments a where path=p_path and public.care_instruction_access(a.circle_id) and
 case p_action
 when 'read' then a.attached or (a.created_by=auth.uid() and a.expires_at>now() and not a.cleaned)
 when 'insert' then not a.attached and not a.cleaned and a.created_by=auth.uid() and a.expires_at>now()
 when 'delete' then not a.attached and a.expires_at<=now()
 else false end);
$$;
create policy care_file_read on storage.objects for select to authenticated
 using(bucket_id='care-instruction-files' and storage.allow_only_operation('storage.object.get_authenticated') and public.care_attachment_allowed(name,'read'));
create policy care_file_insert on storage.objects for insert to authenticated
 with check(bucket_id='care-instruction-files' and public.care_attachment_allowed(name,'insert'));
-- Storage delete also needs SELECT, but only through its delete operation; expired
-- objects may be selected as metadata for cleanup, never downloaded (read policy below).
create policy care_file_cleanup_select on storage.objects for select to authenticated
 using(bucket_id='care-instruction-files' and storage.allow_any_operation(array['storage.object.delete','storage.object.delete_many']) and public.care_attachment_allowed(name,'delete'));
create policy care_file_delete on storage.objects for delete to authenticated
 using(bucket_id='care-instruction-files' and public.care_attachment_allowed(name,'delete'));

create function public.care_attachment_reserve(p_circle uuid,p_file jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.care_instruction_attachments; iid uuid; fid uuid;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if not public.care_instruction_valid('attachment',p_file) then return '{"status":400,"code":"invalid"}'; end if;
 iid:=(p_file->>'instructionId')::uuid; fid:=(p_file->>'id')::uuid;
 perform 1 from public.care_circles where id=p_circle for update;
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if exists(select 1 from public.care_instructions where id=iid and circle_id<>p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 select * into a from public.care_instruction_attachments where id=fid for update;
 if found then
  if a.circle_id<>p_circle or a.instruction_id<>iid or a.created_by<>auth.uid() or a.name<>p_file->>'name'
   or a.sha256<>p_file->>'sha256' or a.size<>(p_file->>'size')::integer or a.mime<>p_file->>'mime'
   then return '{"status":409,"code":"operation_conflict"}'; end if;
  if not a.attached and (a.cleaned or a.expires_at<=now()) then return '{"status":409,"code":"attachment_expired"}'; end if;
 else
  if (select count(*) from public.care_instruction_attachments where circle_id=p_circle and created_by=auth.uid() and not attached and expires_at>now())>=20
   then return '{"status":409,"code":"attachment_limit"}'; end if;
  insert into public.care_instruction_attachments(id,circle_id,instruction_id,created_by,name,mime,size,sha256,path)
   values(fid,p_circle,iid,auth.uid(),p_file->>'name',p_file->>'mime',(p_file->>'size')::integer,p_file->>'sha256',p_circle::text||'/'||fid::text) returning * into a;
 end if;
 return jsonb_build_object('status',200,'path',a.path,'attached',a.attached);
end $$;
create function public.care_attachment_read(p_circle uuid,p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',id,'name',name,'mime',mime,'size',size,'path',path,'sha256',sha256)
 from public.care_instruction_attachments where id=p_id and circle_id=p_circle and attached and public.care_instruction_access(circle_id);
$$;
create function public.care_attachment_cleanup(p_circle uuid,p_cleaned uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return '[]'::jsonb; end if;
 if p_cleaned is not null then
  update public.care_instruction_attachments a set cleaned=true where a.id=p_cleaned and circle_id=p_circle and not attached and expires_at<=now()
   and not exists(select 1 from storage.objects where bucket_id='care-instruction-files' and name=a.path);
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'path',path)) from
  (select id,path from public.care_instruction_attachments where circle_id=p_circle and not attached and not cleaned and expires_at<=now() order by expires_at limit 10)t),'[]'::jsonb);
end $$;

revoke all on function public.care_instruction_access(uuid),public.care_instruction_valid(text,jsonb),public.care_instruction_content_valid(jsonb),
 public.care_instruction_immutable(),public.care_instruction_json(uuid),public.care_instruction_read(uuid,uuid),public.care_instruction_operation(uuid,uuid),
 public.care_instruction_command(uuid,jsonb),public.care_attachment_allowed(text,text),public.care_attachment_reserve(uuid,jsonb),
 public.care_attachment_read(uuid,uuid),public.care_attachment_cleanup(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.care_instruction_access(uuid),public.care_instruction_read(uuid,uuid),public.care_instruction_operation(uuid,uuid),
 public.care_instruction_command(uuid,jsonb),public.care_attachment_allowed(text,text),public.care_attachment_reserve(uuid,jsonb),
 public.care_attachment_read(uuid,uuid),public.care_attachment_cleanup(uuid,uuid) to authenticated;
commit;
