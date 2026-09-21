-- Solo se permite eliminar borradores propios. No se elimina el paciente ni
-- la auditoría ni los eventos técnicos asociados: se desvinculan sus FK.
begin;

alter table public.audit_logs alter column consultation_id drop not null;
alter table public.audit_logs drop constraint audit_logs_consultation_id_fkey;
alter table public.audit_logs add constraint audit_logs_consultation_id_fkey
  foreign key (consultation_id) references public.consultations(id) on delete set null;

alter table public.consultation_usage_events drop constraint consultation_usage_events_consultation_id_fkey;
alter table public.consultation_usage_events add constraint consultation_usage_events_consultation_id_fkey
  foreign key (consultation_id) references public.consultations(id) on delete set null;

-- Los registros desvinculados siguen visibles únicamente para su autor.
create policy "own detached audit select"
on public.audit_logs for select to authenticated
using (consultation_id is null and actor_id = auth.uid());

create policy "own draft consultations delete"
on public.consultations for delete to authenticated
using (doctor_id = auth.uid() and status = 'draft');

-- Auditoría transaccional: si el borrado falla, el evento tampoco persiste.
create function public.audit_draft_consultation_deletion()
returns trigger language plpgsql security invoker set search_path = public
as $$
begin
  insert into public.audit_logs (consultation_id, actor_id, action, before, after)
  values (old.id, auth.uid(), 'consultation_draft_deleted',
    jsonb_build_object('status', old.status, 'consultation_id', old.id), null);
  return old;
end;
$$;

create trigger audit_draft_consultation_deletion
before delete on public.consultations
for each row when (old.status = 'draft')
execute function public.audit_draft_consultation_deletion();

commit;
