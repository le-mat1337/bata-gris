-- Capture actual membership loss after lock waits, without taking circle or job locks.
begin;
alter table public.care_coordination_access_losses add column membership_id uuid references public.care_memberships;
alter table public.care_coordination_access_losses drop constraint care_coordination_access_losses_check;
alter table public.care_coordination_access_losses add constraint care_coordination_access_losses_check check(num_nonnulls(account_id,hospital_id,membership_id)=1);
create index care_coordination_membership_loss on public.care_coordination_access_losses(membership_id,at);
create function public.care_coordination_membership_loss() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.revoked_at is null and new.revoked_at is not null then
 insert into public.care_coordination_access_losses(membership_id,at) values(new.id,clock_timestamp());
 end if;
 return new;
end $$;
create trigger care_coordination_membership_loss after update of revoked_at on public.care_memberships for each row execute function public.care_coordination_membership_loss();
create or replace function public.care_coordination_stop(p_member uuid,p_since timestamptz) returns timestamptz language sql stable security definer set search_path='' as $$
 select min(t.at) from public.care_memberships m join public.care_circles c on c.id=m.circle_id cross join lateral (
 select coalesce((select min(l.at) from public.care_coordination_access_losses l where l.membership_id=m.id),m.revoked_at) as at
 union all select l.at from public.care_coordination_access_losses l where (l.account_id=m.user_id or l.hospital_id=c.hospital_id) and l.at>=p_since
 ) t where m.id=p_member;
$$;
revoke all on function public.care_coordination_membership_loss(),public.care_coordination_stop(uuid,timestamptz) from public,anon,authenticated,service_role;
commit;
