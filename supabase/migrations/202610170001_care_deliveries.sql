-- CU-07. Minimal explicit projection from immutable voice.v1 revisions.
begin;
create table public.care_deliveries(
 id uuid primary key default gen_random_uuid(), consultation_id uuid not null,
 revision int not null, session_version int not null, circle_id uuid not null references public.care_circles,
 patient_id uuid not null, hospital_id uuid not null,
 professional_id uuid not null references auth.users, professional_name text not null,
 encounter_at timestamptz not null, confirmed_at timestamptz not null, published_at timestamptz not null default clock_timestamp(),
 selection jsonb not null, unique(consultation_id,revision),
 foreign key(consultation_id,revision) references public.voice_revisions(consultation_id,revision),
 foreign key(patient_id,hospital_id) references public.patients(id,hospital_id)
);
create table public.care_delivery_items(
 id uuid primary key default gen_random_uuid(), publication_id uuid not null references public.care_deliveries,
 field text not null check(field in ('doctorTreatment','recommendations','alarms','followUp')),
 text text not null check(char_length(text) between 1 and 12000 and btrim(text)<>''),
 replaces_item_id uuid references public.care_delivery_items, unique(publication_id,field), unique(replaces_item_id)
);
create table public.care_delivery_invalidations(
 item_id uuid primary key references public.care_delivery_items, kind text not null check(kind in ('withdrawn','replaced')),
 actor_id uuid not null references auth.users, at timestamptz not null default clock_timestamp(),
 reason text not null check(char_length(btrim(reason)) between 1 and 1000), replacement_id uuid references public.care_delivery_items
);
create table public.care_delivery_incorporations(
 item_id uuid primary key references public.care_delivery_items, instruction_id uuid not null unique references public.care_instructions,
 actor_id uuid not null references auth.users, name text not null, at timestamptz not null default clock_timestamp(),
 membership_id uuid not null references public.care_memberships
);
create table public.care_delivery_operations(
 actor_id uuid not null references auth.users, operation_id uuid not null, scope_id uuid not null,
 domain text not null check(domain in ('medical','care')), request_hash text not null, receipt jsonb not null,
 at timestamptz not null default clock_timestamp(), primary key(actor_id,operation_id)
);
create index care_deliveries_circle on public.care_deliveries(circle_id,published_at);
do $$ declare t text; begin
 foreach t in array array['care_deliveries','care_delivery_items','care_delivery_invalidations','care_delivery_incorporations','care_delivery_operations'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('create trigger immutable_history before update or delete on public.%I for each row execute function public.care_instruction_immutable()',t);
 end loop;
end $$;
alter table public.care_instructions drop constraint care_instructions_origin_check;
alter table public.care_instructions add constraint care_instructions_origin_check check(origin in ('manual_family','professional_delivery'));

create function public.care_delivery_author(p_consultation uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.care_account_enabled(auth.uid()) and exists(
 select 1 from public.consultations c join public.voice_sessions v on v.consultation_id=c.id
 join public.staff_profiles sp on sp.user_id=c.doctor_id and sp.hospital_id=c.hospital_id
 join public.doctors d on d.id=sp.user_id join public.hospitals h on h.id=c.hospital_id
 join public.patients p on p.id=c.patient_id and p.hospital_id=c.hospital_id
 where c.id=p_consultation and c.doctor_id=auth.uid() and v.doctor_id=c.doctor_id
 and sp.role='doctor' and sp.deactivated_at is null and d.deactivated_at is null and h.active);
$$;
create function public.care_delivery_destination(p_circle uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id
 where m.circle_id=p_circle and m.revoked_at is null and public.care_account_enabled(m.user_id));
$$;
create function public.care_delivery_state(p_item uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('state',coalesce(x.kind,'available'),'at',x.at,'reason',x.reason,'replacementId',x.replacement_id)
 from (select 1) t left join public.care_delivery_invalidations x on x.item_id=p_item;
$$;
create function public.care_delivery_json(p_id uuid,p_medical boolean) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',d.id,'consultationId',d.consultation_id,'revision',d.revision,'circleId',d.circle_id,
 'professional',jsonb_build_object('id',d.professional_id,'name',d.professional_name,'at',d.published_at),
 'encounterAt',d.encounter_at,'confirmedAt',d.confirmed_at,'publishedAt',d.published_at,
 'items',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'field',i.field,'text',case when p_medical or inc.item_id is not null or inv.item_id is null then i.text else null end,
 'replacesItemId',i.replaces_item_id,'status',public.care_delivery_state(i.id),
 'incorporation',case when p_medical or inc.item_id is null then null else jsonb_build_object('instructionId',inc.instruction_id,'author',jsonb_build_object('id',inc.actor_id,'name',inc.name,'at',inc.at)) end) order by i.field),'[]')
 from public.care_delivery_items i left join public.care_delivery_incorporations inc on inc.item_id=i.id
 left join public.care_delivery_invalidations inv on inv.item_id=i.id where i.publication_id=d.id))
 from public.care_deliveries d where d.id=p_id;
$$;
create function public.care_delivery_medical_read(p_consultation uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.consultations; s public.voice_sessions; cid uuid; rev public.voice_revisions; closed boolean;
begin
 if not public.care_delivery_author(p_consultation) then return null; end if;
 select * into c from public.consultations where id=p_consultation;
 select * into s from public.voice_sessions where consultation_id=c.id;
 select * into rev from public.voice_revisions where consultation_id=c.id order by revision desc limit 1;
 select id into cid from public.care_circles where patient_id=c.patient_id and hospital_id=c.hospital_id;
 closed:=s.final is not null and (s.final->>'revision')::int=rev.revision;
 return jsonb_build_object('actorId',auth.uid(),'patient',(select jsonb_build_object('id',p.id,'name',p.full_name,'hospitalId',h.id,'hospitalName',h.name) from public.patients p join public.hospitals h on h.id=p.hospital_id where p.id=c.patient_id),
 'circleId',cid,'destination',public.care_delivery_destination(cid),'sessionVersion',s.version,'revision',rev.revision,'confirmedAt',rev.created_at,
 'encounterAt',c.created_at,'closed',coalesce(closed,false),
 'fields',case when closed then (select coalesce(jsonb_agg(jsonb_build_object('field',f,'text',rev.snapshot->'document'->>f) order by f),'[]') from unnest(array['doctorTreatment','recommendations','alarms','followUp']) f where btrim(coalesce(rev.snapshot->'document'->>f,''))<>'') else '[]'::jsonb end,
 'deliveries',coalesce((select jsonb_agg(public.care_delivery_json(id,true) order by published_at desc) from public.care_deliveries where consultation_id=c.id),'[]'));
end $$;
create function public.care_delivery_read(p_circle uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 return jsonb_build_object('deliveries',coalesce((select jsonb_agg(public.care_delivery_json(id,false) order by published_at desc,id) from public.care_deliveries where circle_id=p_circle),'[]'));
end $$;
create function public.care_delivery_receipt(p_scope uuid,p_domain text,p_operation uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb;
begin
 if not (case p_domain when 'medical' then public.care_delivery_author(p_scope) when 'care' then public.care_instruction_access(p_scope) else false end) then return '{"status":404}'; end if;
 select receipt||'{"replayed":true}' into r from public.care_delivery_operations where actor_id=auth.uid() and operation_id=p_operation and domain=p_domain and scope_id=p_scope;
 return coalesce(r,'{"status":200,"pending":true}');
end $$;
create function public.care_delivery_medical_command(p_consultation uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations; s public.voice_sessions; rev public.voice_revisions; cid uuid; op uuid; rh text; prior public.care_delivery_operations;
 d public.care_deliveries; selected jsonb; element jsonb; previous uuid; item uuid; result jsonb; already boolean:=false;
begin
 if not public.care_delivery_author(p_consultation) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('delivery_medical',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 -- voice.v1 uses session before consultation. No circle operation ever takes a voice lock.
 select * into s from public.voice_sessions where consultation_id=p_consultation for update;
 select * into c from public.consultations where id=p_consultation;
 select id into cid from public.care_circles where patient_id=c.patient_id and hospital_id=c.hospital_id for update;
 perform 1 from public.hospitals where id=c.hospital_id for share;
 perform 1 from auth.users where id=auth.uid() for share;
 perform 1 from public.staff_profiles where user_id=auth.uid() for share;
 perform 1 from public.doctors where id=auth.uid() for share;
 if not public.care_delivery_author(p_consultation) then return '{"status":404}'; end if;
 op:=(p_command->>'operationId')::uuid; rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||op::text,707));
 select * into prior from public.care_delivery_operations where actor_id=auth.uid() and operation_id=op;
 if found then
  if prior.scope_id<>p_consultation or prior.domain<>'medical' or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}';
 end if;
 if p_command->>'action'='publish' then
  select jsonb_agg(value order by value->>'field') into selected from jsonb_array_elements(p_command->'selection');
  if jsonb_array_length(selected)<>(select count(distinct value->>'field') from jsonb_array_elements(selected)) then return '{"status":400,"code":"invalid_selection"}'; end if;
  select * into d from public.care_deliveries where consultation_id=c.id and revision=(p_command->>'revision')::int;
  if found then
   if d.selection<>selected then return '{"status":409,"code":"already_published"}'; end if;
   already:=true;
  else
   if cid is null or not public.care_delivery_destination(cid) then return '{"status":409,"code":"no_destination"}'; end if;
   select * into rev from public.voice_revisions where consultation_id=c.id order by revision desc limit 1;
   if s.final is null or rev.revision is null or rev.revision<>(p_command->>'revision')::int or s.version<>(p_command->>'sessionVersion')::int or (s.final->>'revision')::int<>rev.revision then return '{"status":409,"code":"source_changed"}'; end if;
   -- Validate the complete selection before writing any row.
   for element in select value from jsonb_array_elements(selected) loop
    if btrim(coalesce(rev.snapshot->'document'->>(element->>'field'),''))='' then return '{"status":400,"code":"empty_field"}'; end if;
    select i.id into previous from public.care_delivery_items i join public.care_deliveries pd on pd.id=i.publication_id
     where pd.consultation_id=c.id and i.field=element->>'field' and not exists(select 1 from public.care_delivery_invalidations where item_id=i.id);
    if previous is distinct from (element->>'replacesItemId')::uuid then return '{"status":409,"code":"replacement_changed"}'; end if;
   end loop;
   insert into public.care_deliveries(consultation_id,revision,session_version,circle_id,patient_id,hospital_id,professional_id,professional_name,encounter_at,confirmed_at,selection)
    values(c.id,rev.revision,s.version,cid,c.patient_id,c.hospital_id,auth.uid(),coalesce(rev.snapshot->'doctor'->>'name',(select name from public.doctors where id=auth.uid())),c.created_at,rev.created_at,selected) returning * into d;
   for element in select value from jsonb_array_elements(selected) loop
    insert into public.care_delivery_items(publication_id,field,text,replaces_item_id) values(d.id,element->>'field',rev.snapshot->'document'->>(element->>'field'),(element->>'replacesItemId')::uuid) returning id into item;
    if element->>'replacesItemId' is not null then
     insert into public.care_delivery_invalidations(item_id,kind,actor_id,reason,replacement_id) values((element->>'replacesItemId')::uuid,'replaced',auth.uid(),'Fuente reemplazada explícitamente por una nueva entrega. Revisar organización; no es una orden de suspensión.',item);
    end if;
   end loop;
  end if;
 else
  select * into d from public.care_deliveries where id=(p_command->>'publicationId')::uuid and consultation_id=c.id;
  if not found then return '{"status":404}'; end if;
  if btrim(p_command->>'reason')='' then return '{"status":400,"code":"invalid"}'; end if;
  already:=not exists(select 1 from public.care_delivery_items i where publication_id=d.id and not exists(select 1 from public.care_delivery_invalidations where item_id=i.id));
  insert into public.care_delivery_invalidations(item_id,kind,actor_id,reason)
   select id,'withdrawn',auth.uid(),p_command->>'reason' from public.care_delivery_items where publication_id=d.id on conflict do nothing;
 end if;
 result:=jsonb_build_object('status',200,'operationId',op,'publicationId',d.id,'instructionIds','[]'::jsonb,'replayed',false,'already',already);
 insert into public.care_delivery_operations values(auth.uid(),op,p_consultation,'medical',rh,result,clock_timestamp());
 return result;
end $$;

create function public.care_delivery_source(p_instruction uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('contract','care-delivery.v1','publicationId',d.id,'itemId',i.id,'consultationId',d.consultation_id,'revision',d.revision,'field',i.field,
 'patientId',d.patient_id,'hospitalId',d.hospital_id,'circleId',d.circle_id,
 'professional',jsonb_build_object('id',d.professional_id,'name',d.professional_name,'at',d.published_at),'encounterAt',d.encounter_at,
 'confirmedAt',d.confirmed_at,'publishedAt',d.published_at,'incorporatedBy',jsonb_build_object('id',inc.actor_id,'name',inc.name,'at',inc.at),'membershipId',inc.membership_id)
 from public.care_delivery_incorporations inc join public.care_delivery_items i on i.id=inc.item_id join public.care_deliveries d on d.id=i.publication_id where inc.instruction_id=p_instruction;
$$;
create function public.care_delivery_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare source jsonb; old jsonb; txt text; org text;
begin
 select origin into org from public.care_instructions where id=new.instruction_id;
 if org='professional_delivery' then
  source:=public.care_delivery_source(new.instruction_id);
  select text into txt from public.care_delivery_items where id=(source->>'itemId')::uuid;
  if source is null or new.snapshot->'content' is distinct from jsonb_build_object('kind','general','receivedText',txt,'source','Entrega profesional en BataGris','indicationDate',null,'professional',source->'professional'->>'name','medication',null,'note',null) or new.attachment_id is not null
   then raise exception 'Protected professional source' using errcode='23514'; end if;
  select snapshot into old from public.care_instruction_revisions where instruction_id=new.instruction_id and version=new.version-1;
  new.snapshot:=new.snapshot||jsonb_build_object('professionalSource',source,'familyNote',coalesce(new.snapshot->'familyNote',old->'familyNote','null'::jsonb));
 elsif new.snapshot ? 'professionalSource' or new.snapshot ? 'familyNote' then raise exception 'Invalid origin' using errcode='23514';
 end if;
 return new;
end $$;
create trigger care_delivery_revision_guard before insert on public.care_instruction_revisions for each row execute function public.care_delivery_guard();

create function public.care_delivery_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare op uuid; rh text; prior public.care_delivery_operations; element uuid; iid uuid; ids jsonb:='[]'; inc public.care_delivery_incorporations;
 item public.care_delivery_items; d public.care_deliveries; nm text; mid uuid; stamp timestamptz; author jsonb; sn jsonb; current_version int; already boolean:=true; result jsonb;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('delivery_care',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 op:=(p_command->>'operationId')::uuid; rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||op::text,707));
 select * into prior from public.care_delivery_operations where actor_id=auth.uid() and operation_id=op;
 if found then
  if prior.scope_id<>p_circle or prior.domain<>'care' or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}';
 end if;
 select name into nm from public.care_profiles where user_id=auth.uid();
 select id into mid from public.care_memberships where circle_id=p_circle and user_id=auth.uid() and revoked_at is null;
 stamp:=clock_timestamp(); author:=jsonb_build_object('id',auth.uid(),'name',nm,'at',stamp);
 if p_command->>'action'='incorporate' then
  if jsonb_array_length(p_command->'items')<>(select count(distinct value) from jsonb_array_elements(p_command->'items')) then return '{"status":400,"code":"invalid_selection"}'; end if;
  for element in select value::uuid from jsonb_array_elements_text(p_command->'items') loop
   select i.* into item from public.care_delivery_items i join public.care_deliveries p on p.id=i.publication_id where i.id=element and p.circle_id=p_circle;
   if not found then return '{"status":404}'; end if;
   if exists(select 1 from public.care_delivery_invalidations where item_id=element) and not exists(select 1 from public.care_delivery_incorporations where item_id=element) then return '{"status":409,"code":"source_invalidated"}'; end if;
  end loop;
  for element in select value::uuid from jsonb_array_elements_text(p_command->'items') loop
   select * into inc from public.care_delivery_incorporations where item_id=element;
   if found then ids:=ids||jsonb_build_array(inc.instruction_id); continue; end if;
   already:=false; iid:=gen_random_uuid();
   select * into item from public.care_delivery_items where id=element;
   select * into d from public.care_deliveries where id=item.publication_id;
   insert into public.care_instructions(id,circle_id,kind,origin,version,created_by,created_name,created_at) values(iid,p_circle,'general','professional_delivery',1,auth.uid(),nm,stamp);
   insert into public.care_delivery_incorporations values(element,iid,auth.uid(),nm,stamp,mid);
   sn:=jsonb_build_object('version',1,'content',jsonb_build_object('kind','general','receivedText',item.text,'source','Entrega profesional en BataGris','indicationDate',null,'professional',d.professional_name,'medication',null,'note',null),
    'state','active','action','create','reason',null,'reviewer',author,'noteAuthor',null,'attachment',null);
   insert into public.care_instruction_revisions values(iid,p_circle,1,sn,null);
   insert into public.care_instruction_audit(actor_id,circle_id,instruction_id,version,action) values(auth.uid(),p_circle,iid,1,'delivery_incorporated');
   ids:=ids||jsonb_build_array(iid);
  end loop;
 else
  iid:=(p_command->>'instructionId')::uuid;
  select version into current_version from public.care_instructions where id=iid and circle_id=p_circle and origin='professional_delivery' for update;
  if not found then return '{"status":404}'; end if;
  if current_version<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  select snapshot into sn from public.care_instruction_revisions where instruction_id=iid and version=current_version;
  sn:=sn||jsonb_build_object('version',current_version+1,'action','correct','reason',null,'reviewer',author,
   'familyNote',case when p_command->>'text' is null then null else jsonb_build_object('text',p_command->>'text','author',author) end);
  update public.care_instructions set version=version+1 where id=iid;
  insert into public.care_instruction_revisions values(iid,p_circle,current_version+1,sn,null);
  insert into public.care_instruction_audit(actor_id,circle_id,instruction_id,version,action) values(auth.uid(),p_circle,iid,current_version+1,'family_annotation');
  ids:=jsonb_build_array(iid); already:=false;
 end if;
 result:=jsonb_build_object('status',200,'operationId',op,'publicationId',null,'instructionIds',ids,'replayed',false,'already',already);
 insert into public.care_delivery_operations values(auth.uid(),op,p_circle,'care',rh,result,clock_timestamp());
 return result;
end $$;
-- Existing entry points (including assistance) cannot edit the professional original.
alter function public.care_instruction_command(uuid,jsonb) rename to care_instruction_command_before_delivery;
revoke all on function public.care_instruction_command_before_delivery(uuid,jsonb) from public,anon,authenticated,service_role;
create function public.care_instruction_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('command',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 perform public.care_summary_lock(p_circle);
 if p_command->>'action'='correct' and exists(select 1 from public.care_instructions where id=(p_command->>'instructionId')::uuid and circle_id=p_circle and origin='professional_delivery') then return '{"status":409,"code":"protected_source"}'; end if;
 return public.care_instruction_command_before_delivery(p_circle,p_command);
end $$;
-- Public RPCs only. All projection/source/guard helpers remain private.
do $$ declare f record; begin
 for f in select p.oid::regprocedure signature,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'care_delivery_%' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
  if f.proname in ('care_delivery_medical_read','care_delivery_read','care_delivery_receipt','care_delivery_medical_command','care_delivery_command') then execute format('grant execute on function %s to authenticated',f.signature); end if;
 end loop;
end $$;
revoke all on function public.care_instruction_command(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.care_instruction_command(uuid,jsonb) to authenticated;
commit;
