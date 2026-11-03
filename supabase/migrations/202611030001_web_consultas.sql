-- Fase B (ADR-036): consultas del formulario «Soy…» de la landing de labatagris.com.
-- La server action pública las guarda con esta RPC y avisa por mail a info@labatagris.com; administración las ve.
-- Topes: 300 por día en total y 5 por hora por IP (hash con sal del servidor, nunca la IP). Retención: 12 meses.
-- Aditiva: el código anterior no la usa.
begin;
create table public.web_consultas (
 id uuid primary key default gen_random_uuid(),
 perfil text not null check(perfil in ('profesional','familiar','empresa')),
 nombre text not null check(char_length(nombre) between 1 and 120),
 contacto text not null check(char_length(contacto) between 3 and 200),
 datos jsonb not null default '{}' check(jsonb_typeof(datos)='object' and octet_length(datos::text)<=4096),
 mensaje text check(mensaje is null or char_length(mensaje)<=1000),
 ip_hash text check(ip_hash is null or ip_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 reviewed_at timestamptz
);
create index web_consultas_creadas on public.web_consultas(created_at);
create index web_consultas_ip on public.web_consultas(ip_hash,created_at) where ip_hash is not null;
alter table public.web_consultas enable row level security;
revoke all on public.web_consultas from public,anon,authenticated,service_role;

create function public.web_consulta_crear(p_perfil text,p_nombre text,p_contacto text,p_datos jsonb,p_mensaje text,p_ip_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n text:=btrim(coalesce(p_nombre,'')); c text:=btrim(coalesce(p_contacto,'')); m text:=nullif(btrim(coalesce(p_mensaje,'')),''); nid uuid;
begin
 if coalesce(p_perfil,'') not in ('profesional','familiar','empresa') or char_length(n) not between 1 and 120
  or char_length(c) not between 3 and 200 or p_datos is null or jsonb_typeof(p_datos)<>'object' or octet_length(p_datos::text)>4096
  or char_length(coalesce(m,''))>1000 or (p_ip_hash is not null and p_ip_hash !~ '^[a-f0-9]{64}$')
  then return '{"status":400}'; end if;
 perform pg_advisory_xact_lock(hashtextextended('web-consultas',3));
 delete from public.web_consultas where created_at<clock_timestamp()-interval '12 months';
 if (select count(*) from public.web_consultas where created_at>clock_timestamp()-interval '1 day')>=300
  or (p_ip_hash is not null and (select count(*) from public.web_consultas where ip_hash=p_ip_hash and created_at>clock_timestamp()-interval '1 hour')>=5)
  then return '{"status":429}'; end if;
 insert into public.web_consultas(perfil,nombre,contacto,datos,mensaje,ip_hash) values(p_perfil,n,c,p_datos,m,p_ip_hash) returning id into nid;
 return jsonb_build_object('status',200,'id',nid);
end $$;

-- Administración: consultas sin ver, más nuevas primero. Sin el hash de IP.
create function public.web_consultas_list() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.admin_users where user_id=auth.uid()) then return '{"status":404}'; end if;
 return jsonb_build_object('status',200,'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'perfil',perfil,'nombre',nombre,'contacto',contacto,'datos',datos,'mensaje',mensaje,'at',created_at) order by created_at desc)
  from (select * from public.web_consultas where reviewed_at is null order by created_at desc limit 200) w),'[]'));
end $$;

create function public.web_consulta_vista(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.admin_users where user_id=auth.uid()) then return '{"status":404}'; end if;
 update public.web_consultas set reviewed_at=clock_timestamp() where id=p_id and reviewed_at is null;
 if not found then return '{"status":404}'; end if;
 return '{"status":200}';
end $$;

revoke all on function public.web_consulta_crear(text,text,text,jsonb,text,text),public.web_consultas_list(),public.web_consulta_vista(uuid) from public,anon,authenticated,service_role;
grant execute on function public.web_consulta_crear(text,text,text,jsonb,text,text) to anon,authenticated;
grant execute on function public.web_consultas_list(),public.web_consulta_vista(uuid) to authenticated;
commit;
