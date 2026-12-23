-- Tables live in `app`, which the Data API does not expose. Clients can only call the
-- functions in `public`, and each of those checks membership first.

create schema app;

create type app.workspace_kind as enum ('recruiter', 'carrier');
create type app.driver_type as enum ('company_solo', 'company_team', 'owner_solo', 'owner_team');
create type app.driver_status as enum ('new', 'open', 'applied', 'voicemail', 'not_interested', 'no_answer');
create type app.interest_state as enum ('interested', 'passed', 'rejected');
create type app.partner_state as enum ('pending', 'active');

-- Shapes of the JSON documents. Writes are cast through these types, so stored values
-- always have the right type and unknown keys are dropped. Names match src/domain/types.ts.
create type app.person as (
  name text, phone text, email text, "expYears" numeric, "expMonths" numeric,
  home text, "cdlState" text, mvr text, sap text, psp text, age numeric
);
create type app.profile as (
  loads text[], cls text, "truckYear" numeric, plate text, miles numeric, otr numeric, "timeOff" text, endorsements text[],
  pay numeric, "payUnit" text, tax text, "laneNotes" text, routes text[], "readyDate" text
);
create type app.terms as (
  classes text[], loads text[], "minExpMonths" numeric, "minAge" numeric, "cdlStates" text[], "homeStates" text[],
  mvr text, sap text[], psp text, endorsements text[], pay numeric, "payUnit" text, miles numeric, otr numeric,
  "neededBy" text, routes text[], "minTruckYear" numeric, plate text, levels jsonb
);

create table app.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null
);

create table app.workspaces (
  id uuid primary key default gen_random_uuid(),
  kind app.workspace_kind not null,
  name text not null check (length(trim(name)) between 1 and 200),
  usdot text not null default '',
  mc text not null default '',
  -- Only changed by the platform owner, after checking USDOT and MC with FMCSA.
  verified boolean not null default false,
  base text not null default '',
  contact jsonb not null default '{"name":"","role":"","phone":"","email":""}',
  telegram text not null default '' check (telegram = '' or telegram ~ '^https://\S+$'),
  whatsapp text not null default '' check (whatsapp = '' or whatsapp ~ '^https://\S+$'),
  lease jsonb,
  created_at timestamptz not null default now()
);

create table app.members (
  user_id uuid not null references auth.users on delete cascade,
  workspace_id uuid not null references app.workspaces on delete cascade,
  primary key (user_id, workspace_id)
);
create index on app.members (workspace_id);

create sequence app.driver_number start 10001;
create function app.next_driver_id() returns text language sql volatile set search_path = ''
  as $$ select 'DRV-' || nextval('app.driver_number') $$;

create table app.drivers (
  id text primary key default app.next_driver_id(),
  co_driver_id text unique,
  recruiter_id uuid not null references app.workspaces on delete cascade,
  type app.driver_type,
  people jsonb not null check (jsonb_typeof(people) = 'array' and jsonb_array_length(people) between 1 and 2 and length(people::text) < 10000),
  profile jsonb not null check (length(profile::text) < 10000),
  extra jsonb not null default '{}' check (jsonb_typeof(extra) = 'object' and length(extra::text) < 20000),
  consent boolean not null default false,
  status app.driver_status not null default 'new',
  missed_calls int not null default 0,
  last_missed_on date,
  created_at timestamptz not null default clock_timestamp(),
  -- Nothing is shared with carriers without the driver's agreement.
  check (consent or status not in ('open', 'applied'))
);
create index on app.drivers (recruiter_id, created_at desc);
create index on app.drivers (type) where status = 'open';

create table app.offers (
  id uuid primary key default gen_random_uuid(),
  carrier_id uuid not null references app.workspaces on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  active boolean not null default true,
  openings int not null default 1 check (openings >= 0),
  type app.driver_type not null,
  terms jsonb not null,
  created_at timestamptz not null default clock_timestamp()
);
create index on app.offers (carrier_id, created_at);

create table app.interests (
  driver_id text not null references app.drivers on delete cascade,
  carrier_id uuid not null references app.workspaces on delete cascade,
  offer_id uuid not null references app.offers on delete cascade,
  state app.interest_state not null,
  updated_at timestamptz not null default now(),
  primary key (driver_id, carrier_id)
);
create index on app.interests (carrier_id);
create index on app.interests (offer_id);

-- The primary key allows one carrier per driver at a time.
create table app.applications (
  driver_id text primary key references app.drivers on delete cascade,
  carrier_id uuid not null references app.workspaces on delete cascade,
  offer_id uuid not null references app.offers on delete cascade,
  stage int not null default 0,
  updated_by text not null,
  declined boolean not null default false,
  applied_on date not null,
  contact_until date not null,
  hired_on date,
  created_at timestamptz not null default clock_timestamp()
);
create index on app.applications (carrier_id);
create index on app.applications (offer_id);

create table app.partnerships (
  recruiter_id uuid not null references app.workspaces on delete cascade,
  carrier_id uuid not null references app.workspaces on delete cascade,
  state app.partner_state not null default 'pending',
  primary key (recruiter_id, carrier_id)
);
create index on app.partnerships (carrier_id);

create table app.access_log (
  id bigint generated always as identity primary key,
  carrier_id uuid not null references app.workspaces on delete cascade,
  user_id uuid references auth.users on delete set null,
  at timestamptz not null default now(),
  text text not null
);
create index on app.access_log (carrier_id, id desc);

-- A second lock behind the unexposed schema: no policies means no direct access.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;

-- A sign-up carries the company in its metadata, so the workspace exists even while the
-- email is still unconfirmed. Carriers always start unverified.
create function app.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}');
  w uuid;
begin
  insert into app.profiles (id, name) values (new.id, coalesce(nullif(trim(m->>'name'), ''), split_part(new.email, '@', 1)));
  if m->>'kind' in ('recruiter', 'carrier') then
    if m->>'kind' = 'carrier' and (coalesce(m->>'usdot', '') !~ '^\d{1,8}$' or coalesce(m->>'mc', '') !~ '^\d{1,8}$') then
      raise exception 'USDOT and MC numbers are required.';
    end if;
    insert into app.workspaces (kind, name, usdot, mc, contact)
    values (
      (m->>'kind')::app.workspace_kind, trim(m->>'company'),
      case m->>'kind' when 'carrier' then m->>'usdot' else '' end,
      case m->>'kind' when 'carrier' then m->>'mc' else '' end,
      jsonb_build_object('name', coalesce(m->>'name', ''), 'role', '', 'phone', '', 'email', new.email)
    ) returning id into w;
    insert into app.members values (new.id, w);
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.handle_new_user();
