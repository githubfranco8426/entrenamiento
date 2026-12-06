-- Append-only evidence is independent of mutable link rows and auth account deletion.
create table public.coach_consent_audit (
  event_id bigint generated always as identity primary key,
  link_id uuid not null,
  coach_id uuid not null,
  athlete_id uuid not null,
  event_type text not null,
  actor_id uuid,
  occurred_at timestamptz not null default now(),
  status text not null,
  invited_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz,
  coach_email text,
  athlete_email text
);
alter table public.coach_consent_audit enable row level security;
revoke all on public.coach_consent_audit from public, anon, authenticated, service_role;
revoke all on sequence public.coach_consent_audit_event_id_seq from public, anon, authenticated, service_role;

-- Snapshot original data before repairing identity or revoking unverified links.
insert into public.coach_consent_audit(link_id,coach_id,athlete_id,event_type,status,invited_at,accepted_at,created_at,coach_email,athlete_email)
select id,coach_id,athlete_id,'legacy_snapshot',status,invited_at,accepted_at,created_at,coach_email,athlete_email
from public.coach_athlete_links;
insert into public.coach_consent_audit(link_id,coach_id,athlete_id,event_type,status,invited_at,accepted_at,created_at,coach_email,athlete_email)
select id,coach_id,athlete_id,'migration_revocation','revoked',invited_at,accepted_at,created_at,coach_email,athlete_email
from public.coach_athlete_links where status = 'active';

-- Enforce consent at the database boundary, including direct PostgREST writes.
-- Existing active links cannot be distinguished from forged links; revoke them
-- so every relationship requires a fresh athlete acceptance after deployment.
update public.coach_athlete_links set status = 'revoked'
where status = 'active';

-- Repair every cached identity, including invitations created before this fix.
update public.coach_athlete_links l set coach_email = u.email
from auth.users u where u.id = l.coach_id;

-- Only the caller's own auth email is exposed; clients cannot choose an id.
create or replace function public.consent_own_email()
returns text language sql security definer stable
set search_path = pg_catalog, auth
as $$ select email::text from auth.users where id = auth.uid() $$;
revoke all on function public.consent_own_email() from public, anon;
grant execute on function public.consent_own_email() to authenticated;

create or replace function public.enforce_coach_athlete_consent()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare actor uuid := auth.uid();
begin
  -- Trusted database/service operations retain their existing privileges.
  if current_user <> 'authenticated' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if actor is distinct from new.coach_id or new.status <> 'pending' or new.accepted_at is not null then
      raise exception 'Only the coach may create a pending invitation';
    end if;
    new.coach_email := public.consent_own_email();
    return new;
  end if;

  if new.id is distinct from old.id or new.coach_id is distinct from old.coach_id
     or new.athlete_id is distinct from old.athlete_id or new.created_at is distinct from old.created_at then
    raise exception 'Link identity cannot be changed';
  end if;
  if actor = old.coach_id then
    if old.status = 'active' and (new.invited_at is distinct from old.invited_at or new.athlete_email is distinct from old.athlete_email or new.coach_email is distinct from old.coach_email) then
      raise exception 'Active invitation metadata cannot be changed';
    end if;
    new.coach_email := public.consent_own_email();
    if new.accepted_at is distinct from old.accepted_at then
      raise exception 'Only the athlete can accept';
    end if;
    if new.status = 'active' and old.status <> 'active' then
      raise exception 'Only the athlete can accept';
    end if;
    if old.status = 'active' and new.status = 'pending' then
      raise exception 'Active links must be revoked first';
    end if;

  elsif actor = old.athlete_id then
    if new.athlete_email is distinct from old.athlete_email or new.coach_email is distinct from old.coach_email
       or new.invited_at is distinct from old.invited_at then
      raise exception 'Athlete cannot modify invitation metadata';
    end if;
    if new.status = 'active' then
      if old.status <> 'pending' then raise exception 'Acceptance requires a pending invitation'; end if;
      new.accepted_at := now();
    elsif new.status = 'revoked' and old.status in ('pending', 'active') then
      new.accepted_at := old.accepted_at; -- Status, not this timestamp, controls access.
    else
      raise exception 'Invalid athlete response';
    end if;
  else
    raise exception 'Not a participant';
  end if;
  return new;
end;
$$;

create trigger enforce_coach_athlete_consent
before insert or update on public.coach_athlete_links
for each row execute function public.enforce_coach_athlete_consent();

-- Record transitions atomically; clients cannot write the evidence table directly.
create function public.record_coach_consent_event() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare event text;
begin
  if tg_op = 'INSERT' then event := 'invited';
  elsif new.status is distinct from old.status then
    event := case new.status when 'pending' then 'invited' when 'active' then 'accepted' when 'revoked' then 'revoked' end;
  elsif new.status = 'pending' and new.invited_at is distinct from old.invited_at then event := 'invited';
  else return new;
  end if;
  insert into public.coach_consent_audit(link_id,coach_id,athlete_id,event_type,actor_id,status,invited_at,accepted_at,created_at,coach_email,athlete_email)
  values (new.id,new.coach_id,new.athlete_id,event,auth.uid(),new.status,new.invited_at,new.accepted_at,new.created_at,new.coach_email,new.athlete_email);
  return new;
end $$;
revoke all on function public.record_coach_consent_event() from public, anon, authenticated, service_role;
create trigger record_coach_consent_event after insert or update on public.coach_athlete_links
for each row execute function public.record_coach_consent_event();

-- A DELETE would erase the live relationship and allow bypassing transition rules.
create function public.prevent_coach_link_delete() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'Links cannot be deleted; revoke them instead';
end $$;
create trigger prevent_coach_link_delete before delete on public.coach_athlete_links
for each row execute function public.prevent_coach_link_delete();

-- Account deletion: links reference auth.users without ON DELETE, and the
-- delete guard above blocks removing them. When an auth account is deleted,
-- remove that user's links and every audit row that identifies them, so no
-- personal evidence survives the account. Other users' history is untouched.
create or replace function public.prevent_coach_link_delete() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if current_setting('app.account_deletion', true) = 'on' then
    return old;
  end if;
  raise exception 'Links cannot be deleted; revoke them instead';
end $$;

create function public.purge_coach_data_on_account_delete() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  perform set_config('app.account_deletion', 'on', true);
  delete from public.coach_consent_audit
  where coach_id = old.id or athlete_id = old.id or actor_id = old.id
     or (old.email is not null and (coach_email = old.email or athlete_email = old.email));
  delete from public.coach_athlete_links where coach_id = old.id or athlete_id = old.id;
  perform set_config('app.account_deletion', 'off', true);
  return old;
end $$;
revoke all on function public.purge_coach_data_on_account_delete() from public, anon, authenticated, service_role;
create trigger purge_coach_data_on_account_delete before delete on auth.users
for each row execute function public.purge_coach_data_on_account_delete();
