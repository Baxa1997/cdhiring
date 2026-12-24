-- The platform owner approves carriers and adds colleagues in the app instead of with SQL.

-- Only set by hand in the SQL editor: no function in `public` changes it.
alter table app.profiles add column admin boolean not null default false;

-- A carrier is approved (`verified`), blocked, or waiting for the check.
alter table app.workspaces
  add column blocked boolean not null default false,
  -- Why the carrier was blocked last. The carrier reads it while it is blocked.
  add column block_reason text not null default '' check (length(block_reason) <= 500),
  add column reviewed_at timestamptz,
  add constraint blocked_or_verified check (not (blocked and verified));

-- People who may join a company as soon as they own a confirmed account with this address.
create table app.invites (
  workspace_id uuid not null references app.workspaces on delete cascade,
  email text not null check (email = lower(email)),
  created_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, email)
);
create index on app.invites (email);
alter table app.invites enable row level security;

create function app.accept_invites() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app.members (user_id, workspace_id) select new.id, i.workspace_id from app.invites i where i.email = lower(new.email) on conflict do nothing;
  delete from app.invites where email = lower(new.email);
  return new;
end $$;
-- Only a confirmed address proves who somebody is.
create trigger on_auth_user_confirmed after insert or update of email, email_confirmed_at on auth.users
  for each row when (new.email_confirmed_at is not null) execute function app.accept_invites();

create function app.require_admin() returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from app.profiles where id = auth.uid() and admin) then raise exception 'Only an administrator can do this.' using errcode = '42501'; end if;
end $$;

-- As before, and now with the administrator flag and the reason for a block.
create or replace function public.me() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user', jsonb_build_object('id', u.id, 'name', p.name, 'email', u.email, 'admin', p.admin),
    'workspaces', coalesce((select jsonb_agg(app.workspace_json(w) order by w.kind, w.created_at, w.name)
      from app.workspaces w join app.members m on m.workspace_id = w.id where m.user_id = u.id), '[]'))
  from auth.users u join app.profiles p on p.id = u.id where u.id = auth.uid()
$$;
create or replace function app.workspace_json(w app.workspaces) returns jsonb language sql stable set search_path = '' as $$
  select case w.kind when 'recruiter' then jsonb_build_object('kind', w.kind, 'id', w.id, 'name', w.name)
  else jsonb_build_object('kind', w.kind, 'id', w.id, 'name', w.name, 'usdot', w.usdot, 'mc', w.mc, 'verified', w.verified, 'base', w.base,
    'contact', w.contact, 'telegram', w.telegram, 'whatsapp', w.whatsapp, 'lease', w.lease, 'blockReason', case when w.blocked then w.block_reason end) end
$$;

-- Carrier --------------------------------------------------------------------------------

-- Corrects the numbers from the sign-up, and asks for a new check after a block.
create function public.resubmit_company(p_workspace uuid, p_usdot text, p_mc text) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.member_of(p_workspace);
begin
  if w.kind <> 'carrier' or w.verified then raise exception 'These numbers can no longer be changed.'; end if;
  if coalesce(p_usdot, '') !~ '^\d{1,8}$' or coalesce(p_mc, '') !~ '^\d{1,8}$' then raise exception 'USDOT and MC numbers are required.'; end if;
  update app.workspaces set usdot = p_usdot, mc = p_mc, blocked = false where id = w.id;
end $$;

-- Administrator --------------------------------------------------------------------------

create function public.admin_companies() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', w.id, 'kind', w.kind, 'name', w.name, 'usdot', w.usdot, 'mc', w.mc, 'base', w.base, 'contact', w.contact,
      -- Recruiters need no check.
      'state', case when w.kind = 'recruiter' or w.verified then 'approved' when w.blocked then 'blocked' else 'waiting' end,
      'blockReason', w.block_reason, 'createdAt', w.created_at, 'reviewedAt', w.reviewed_at,
      'inHiring', (select count(*) from app.applications a where a.carrier_id = w.id and not a.declined and a.hired_on is null),
      'people', (select coalesce(jsonb_agg(jsonb_build_object('email', x.email, 'name', x.name) order by x.name is null, x.name, x.email), '[]') from (
          select u.email::text, p.name from app.members m join auth.users u on u.id = m.user_id join app.profiles p on p.id = u.id where m.workspace_id = w.id
          union all select i.email, null from app.invites i where i.workspace_id = w.id) x)
    ) order by w.created_at desc, w.name), '[]') from app.workspaces w);
end $$;

create function public.admin_approve(p_company uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update app.workspaces set verified = true, blocked = false, block_reason = '', reviewed_at = now() where id = p_company and kind = 'carrier';
  if not found then raise exception 'This company no longer exists.'; end if;
end $$;

-- Takes effect at once: every carrier function asks for `verified`. Drivers in hiring go back
-- to their recruiters the same way as after a decline. Placements stay.
create function public.admin_block(p_company uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare reason text := trim(coalesce(p_reason, ''));
begin
  perform app.require_admin();
  if length(reason) not between 1 and 500 then raise exception 'Write a reason of up to 500 characters.'; end if;
  update app.workspaces set verified = false, blocked = true, block_reason = reason, reviewed_at = now() where id = p_company and kind = 'carrier';
  if not found then raise exception 'This company no longer exists.'; end if;
  update app.applications set declined = true, decline_reason = 'This carrier was blocked by cdlhiring.ai.', updated_by = 'cdlhiring.ai'
  where carrier_id = p_company and not declined and hired_on is null;
  delete from app.interests where carrier_id = p_company and state = 'interested';
  delete from app.questions where carrier_id = p_company;
  delete from app.partnerships where carrier_id = p_company;
end $$;

-- Returns whether the person is in already. Otherwise they join with their first sign-in.
create function public.admin_add_person(p_company uuid, p_email text) returns boolean language plpgsql security definer set search_path = '' as $$
declare address text := lower(trim(coalesce(p_email, ''))); person uuid;
begin
  perform app.require_admin();
  if address !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(address) > 254 then raise exception 'Enter a valid email address.'; end if;
  perform 1 from app.workspaces where id = p_company;
  if not found then raise exception 'This company no longer exists.'; end if;
  select id into person from auth.users where lower(email) = address and email_confirmed_at is not null limit 1;
  if person is null then
    insert into app.invites (workspace_id, email) values (p_company, address) on conflict do nothing;
    return false;
  end if;
  insert into app.members (user_id, workspace_id) values (person, p_company) on conflict do nothing;
  return true;
end $$;

create function public.admin_remove_person(p_company uuid, p_email text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  delete from app.members m using auth.users u where u.id = m.user_id and m.workspace_id = p_company and lower(u.email) = lower(p_email);
  delete from app.invites where workspace_id = p_company and email = lower(p_email);
end $$;

-- Signed-in users only. Supabase grants new functions to `anon` by default.
do $$ declare f regprocedure; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
