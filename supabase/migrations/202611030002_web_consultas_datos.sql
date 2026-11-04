-- Fase B (ADR-036), revisión final: los campos de una consulta son texto plano y acotado. La RPC es pública (anon):
-- sin esto, un JSON armado a mano con objetos o números rompía la lista de Administración · Web.
-- Hasta 12 campos, etiquetas de hasta 80 caracteres y valores de texto de hasta 200. Aditiva.
begin;
create or replace function public.web_consulta_crear(p_perfil text,p_nombre text,p_contacto text,p_datos jsonb,p_mensaje text,p_ip_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n text:=btrim(coalesce(p_nombre,'')); c text:=btrim(coalesce(p_contacto,'')); m text:=nullif(btrim(coalesce(p_mensaje,'')),''); nid uuid;
begin
 if coalesce(p_perfil,'') not in ('profesional','familiar','empresa') or char_length(n) not between 1 and 120
  or char_length(c) not between 3 and 200 or p_datos is null or jsonb_typeof(p_datos)<>'object' or octet_length(p_datos::text)>4096
  or (select count(*) from jsonb_object_keys(p_datos))>12
  or exists(select 1 from jsonb_each(p_datos) d where jsonb_typeof(d.value)<>'string' or char_length(d.key)>80 or char_length(d.value#>>'{}')>200)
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
revoke all on function public.web_consulta_crear(text,text,text,jsonb,text,text) from public,anon,authenticated,service_role;
grant execute on function public.web_consulta_crear(text,text,text,jsonb,text,text) to anon,authenticated;
commit;
