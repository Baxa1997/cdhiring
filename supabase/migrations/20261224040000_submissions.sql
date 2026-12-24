-- Submissions that hold up over time: contact access can be extended, placements outlive the
-- driver's profile, hired drivers can come back, declines carry a reason, and the first
-- recruiter to submit a driver to a carrier keeps that driver there.

alter table app.applications
  add column decline_reason text not null default '' check (length(decline_reason) <= 500),
  -- Whether the hire took an opening, so undoing it gives back exactly that.
  add column filled boolean not null default false;
update app.applications set filled = true where hired_on is not null;

-- The recruiter's record of a hire. It has no link to the driver's profile and no contact
-- details, so it stays when the profile is deleted.
create table app.placements (
  id uuid primary key default gen_random_uuid(),
  recruiter_id uuid not null references app.workspaces on delete cascade,
  carrier_id uuid references app.workspaces on delete set null,
  carrier_name text not null,
  offer_title text not null,
  driver_id text not null,
  driver_name text not null,
  driver_type app.driver_type not null,
  hired_on date not null,
  left_on date check (left_on >= hired_on),
  created_at timestamptz not null default clock_timestamp()
);
create index on app.placements (recruiter_id, hired_on desc);
create unique index on app.placements (driver_id) where left_on is null;

-- Submissions that are over. Deleted with the driver's profile.
create table app.past_submissions (
  id uuid primary key default gen_random_uuid(),
  driver_id text not null references app.drivers on delete cascade,
  carrier_id uuid not null references app.workspaces on delete cascade,
  offer_title text not null,
  applied_on date not null,
  ended_on date not null,
  outcome text not null check (outcome in ('declined', 'withdrawn', 'left')),
  reason text not null default '',
  created_at timestamptz not null default clock_timestamp()
);
create index on app.past_submissions (driver_id);
create index on app.past_submissions (carrier_id);

alter table app.placements enable row level security;
alter table app.past_submissions enable row level security;

create function app.names(people jsonb) returns text language sql immutable set search_path = ''
  as $$ select string_agg(p->>'name', ' & ' order by n) from jsonb_array_elements(people) with ordinality x(p, n) $$;
create function app.phone_keys(people jsonb) returns text[] language sql immutable set search_path = ''
  as $$ select coalesce(array_agg(app.phone_key(p->>'phone')) filter (where app.phone_key(p->>'phone') <> ''), '{}') from jsonb_array_elements(people) p $$;

insert into app.placements (recruiter_id, carrier_id, carrier_name, offer_title, driver_id, driver_name, driver_type, hired_on)
select d.recruiter_id, a.carrier_id, c.name, o.title, d.id, app.names(d.people), d.type, a.hired_on
from app.applications a join app.drivers d on d.id = a.driver_id join app.workspaces c on c.id = a.carrier_id join app.offers o on o.id = a.offer_id
where a.hired_on is not null;

-- How long a carrier keeps the contact details. CONTACT_DAYS in src/api/recruiter.ts says the same.
create function app.contact_end() returns date language sql stable set search_path = ''
  as $$ select app.today() + 14 $$;

-- The people a carrier already got from recruiters who still have the profile, by phone.
-- Numbers with fewer than ten digits are typing errors and prove nothing.
create function app.claims(p_carrier uuid) returns table (recruiter_id uuid, phone text) language sql stable set search_path = '' as $$
  select x.recruiter_id, k from (
      select driver_id from app.applications where carrier_id = p_carrier
      union select driver_id from app.past_submissions where carrier_id = p_carrier) s
    join app.drivers x on x.id = s.driver_id, unnest(app.phone_keys(x.people)) k
  where length(k) = 10
$$;
-- Another recruiter was first to submit this person to the carrier.
create function app.taken(d app.drivers, p_carrier uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from app.claims(p_carrier) c where c.recruiter_id <> d.recruiter_id and c.phone = any (app.phone_keys(d.people)))
$$;

create or replace function app.reached_carriers(d app.drivers) returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct w.name), '{}')
  from app.offers o join app.workspaces w on w.id = o.carrier_id
  where w.verified and app.is_hiring(o) and o.type = d.type and app.reaches(app.evaluate(d, o)) and not app.taken(d, w.id)
$$;

create or replace function app.screened(o app.offers) returns table (driver app.drivers, evaluation jsonb, requested boolean) language sql stable set search_path = '' as $$
  -- The same check as app.taken(), but reads the claims once and not for every driver.
  with claims as materialized (select * from app.claims(o.carrier_id))
  select d, app.evaluate(d, o), coalesce(i.state = 'interested', false)
  from app.drivers d left join app.interests i on i.driver_id = d.id and i.carrier_id = o.carrier_id
  where d.status = 'open' and app.is_hiring(o) and coalesce(i.state, 'interested') = 'interested'
    and not exists (select 1 from unnest(app.phone_keys(d.people)) k join claims c on c.phone = k where c.recruiter_id <> d.recruiter_id)
$$;

create or replace function app.application_json(a app.applications) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('driverId', a.driver_id, 'stage', a.stage, 'updatedBy', a.updated_by, 'declined', a.declined, 'declineReason', a.decline_reason,
    'appliedOn', a.applied_on, 'contactUntil', a.contact_until, 'hiredOn', a.hired_on)
$$;

-- Recruiter ------------------------------------------------------------------------------

create function app.interest_options(d app.drivers, p_state app.interest_state) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('carrier', app.workspace_json(c), 'offer', app.offer_json(o), 'evaluation', e,
      'canApply', app.is_hiring(o) and not t, 'taken', t) order by (e->>'score')::int desc, c.name), '[]')
  from app.interests i join app.offers o on o.id = i.offer_id join app.workspaces c on c.id = i.carrier_id,
    lateral app.evaluate(d, o) e, lateral app.taken(d, c.id) t
  where d.status = 'open' and i.driver_id = d.id and i.state = p_state
$$;

create or replace function public.get_driver(p_workspace uuid, p_driver text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d app.drivers; w app.workspaces := app.require_recruiter(p_workspace); complete boolean;
begin
  select * into d from app.drivers where id = p_driver and recruiter_id = w.id;
  if not found then raise exception 'Driver not found.'; end if;
  complete := app.is_complete(d);
  return jsonb_build_object(
    'driver', app.driver_json(d),
    'publicProfile', case when complete then app.anonymous(d) end,
    'alerted', case when d.status = 'open' then to_jsonb(app.reached_carriers(d)) else '[]' end,
    'interested', app.interest_options(d, 'interested'),
    'rejected', app.interest_options(d, 'rejected'),
    'dedicated', case when complete then (
      select coalesce(jsonb_agg(jsonb_build_object('carrier', app.workspace_json(c), 'offer', app.offer_json(o), 'evaluation', e,
        'canApply', (e->>'score')::int > 70 and not t, 'taken', t) order by (e->>'score')::int desc, c.name), '[]')
      from app.partnerships s join app.workspaces c on c.id = s.carrier_id join app.offers o on o.carrier_id = c.id,
        lateral app.evaluate(d, o) e, lateral app.taken(d, c.id) t
      where s.recruiter_id = w.id and s.state = 'active' and app.suits_dedicated(d, o)) else '[]' end,
    'application', (select app.submission_json(a) from app.applications a where a.driver_id = d.id),
    'past', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'carrierName', c.name, 'offerTitle', p.offer_title,
        'appliedOn', p.applied_on, 'endedOn', p.ended_on, 'outcome', p.outcome, 'reason', p.reason) order by p.created_at desc), '[]')
      from app.past_submissions p join app.workspaces c on c.id = p.carrier_id where p.driver_id = d.id));
end $$;

create or replace function public.update_driver(p_workspace uuid, p_driver text, p_patch jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver); was app.driver_type := d.type; known text[] := app.phone_keys(d.people); other app.drivers;
begin
  d.type := (p_patch->>'type')::app.driver_type;
  d.people := app.clean_people(p_patch->'people');
  d.profile := app.clean_profile(p_patch->'profile');
  d.consent := coalesce((p_patch->>'consent')::boolean, false);
  -- Only a changed number is compared: older profiles may already share one.
  if not app.phone_keys(d.people) <@ known then
    perform pg_advisory_xact_lock(hashtextextended(d.recruiter_id::text, 0));
    select x.* into other from app.drivers x, unnest(app.phone_keys(x.people)) k
    where x.recruiter_id = d.recruiter_id and x.id <> d.id and k = any (app.phone_keys(d.people)) and k <> all (known) limit 1;
    if found then
      raise exception '% (%) already has this phone number. If it is the same person, keep only one of the two profiles.', app.names(other.people), other.id;
    end if;
  end if;
  if d.type is distinct from was then
    if d.status = 'applied' then raise exception 'The driver type cannot change while the driver is submitted to a carrier.'; end if;
    d.co_driver_id := case when app.is_team(d.type) then coalesce(d.co_driver_id, app.next_driver_id()) end;
  end if;
  if d.status = 'applied' and not d.consent then raise exception 'Withdraw the driver from the carrier first.'; end if;
  -- A new type or withdrawn consent takes the profile away from carriers.
  if d.status = 'open' and (d.type is distinct from was or not d.consent) then
    d.status := 'new';
    delete from app.interests where driver_id = d.id;
  end if;
  if d.status in ('open', 'applied') and not app.is_complete(d) then raise exception 'A shared profile has to stay complete.'; end if;
  update app.drivers set type = d.type, co_driver_id = d.co_driver_id, people = d.people, profile = d.profile, consent = d.consent, status = d.status where id = d.id;
end $$;

-- Submits the driver to one carrier and unlocks contact details for that carrier only.
create or replace function public.apply_to_offer(p_workspace uuid, p_driver text, p_offer uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver); o app.offers; w app.workspaces := app.require_recruiter(p_workspace);
begin
  perform app.assert_shareable(d);
  select x.* into o from app.offers x join app.workspaces c on c.id = x.carrier_id where x.id = p_offer and c.verified;
  if not found or not app.is_hiring(o) then raise exception 'This offer is no longer open.'; end if;
  -- A carrier that asked can still get the driver after the recruiter rejected it or withdrew.
  if not (d.status = 'open' and exists (select 1 from app.interests i where i.driver_id = d.id and i.offer_id = o.id and i.state in ('interested', 'rejected')))
    and not (app.suits_dedicated(d, o) and (app.evaluate(d, o)->>'score')::int > 70
      and exists (select 1 from app.partnerships s where s.recruiter_id = w.id and s.carrier_id = o.carrier_id and s.state = 'active'))
  then raise exception 'This carrier did not ask for the driver and is not a dedicated carrier.'; end if;
  -- One submission per carrier at a time, so of two recruiters exactly one is first.
  perform pg_advisory_xact_lock(hashtextextended(o.carrier_id::text, 1));
  if app.taken(d, o.carrier_id) then raise exception 'Another recruiter already submitted this driver to this carrier.'; end if;
  update app.drivers set status = 'applied', missed_calls = 0, last_missed_on = null where id = d.id;
  insert into app.applications (driver_id, carrier_id, offer_id, updated_by, applied_on, contact_until)
  values (d.id, o.carrier_id, o.id, w.name, app.today(), app.contact_end());
end $$;

-- Only the recruiter can do this, after asking the driver again.
create function public.extend_contact(p_workspace uuid, p_driver text) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver);
begin
  update app.applications set contact_until = app.contact_end() where driver_id = d.id and not declined and hired_on is null;
  if not found then raise exception 'This driver is not in the hiring process.'; end if;
end $$;

-- Moves a submission to the history. The carrier loses access and does not see the driver
-- again, unless the recruiter submits once more. A decline is the carrier's own answer.
create function app.close_submission(a app.applications, p_outcome text, p_ended date) returns void language plpgsql set search_path = '' as $$
begin
  delete from app.applications where driver_id = a.driver_id;
  insert into app.past_submissions (driver_id, carrier_id, offer_title, applied_on, ended_on, outcome, reason)
  select a.driver_id, a.carrier_id, o.title, a.applied_on, p_ended, p_outcome, a.decline_reason from app.offers o where o.id = a.offer_id;
  insert into app.interests as i (driver_id, carrier_id, offer_id, state) values (a.driver_id, a.carrier_id, a.offer_id, 'passed')
  on conflict (driver_id, carrier_id) do update set offer_id = excluded.offer_id, updated_at = now(),
    state = case when p_outcome = 'declined' or i.state = 'passed' then 'passed' else 'rejected' end::app.interest_state;
end $$;

-- After a carrier's decline, or when the driver withdraws.
create or replace function public.end_submission(p_workspace uuid, p_driver text) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver); a app.applications;
begin
  select * into a from app.applications where driver_id = d.id;
  if not found then raise exception 'This driver is not submitted to a carrier.'; end if;
  if a.hired_on is not null then raise exception 'This driver is already hired.'; end if;
  perform app.close_submission(a, case when a.declined then 'declined' else 'withdrawn' end, app.today());
  update app.drivers set status = 'open' where id = d.id;
end $$;

-- A hired driver left the carrier. They start again as a lead: nothing is shared until they agree.
create function public.end_placement(p_workspace uuid, p_driver text, p_left_on date) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver); a app.applications;
begin
  select * into a from app.applications where driver_id = d.id and hired_on is not null;
  if not found then raise exception 'This driver is not hired.'; end if;
  -- One day of slack for time zones ahead of app.today().
  if p_left_on is null or p_left_on not between a.hired_on and app.today() + 1 then raise exception 'Choose a day between the hire and today.'; end if;
  update app.placements set left_on = p_left_on where driver_id = d.id and left_on is null;
  perform app.close_submission(a, 'left', p_left_on);
  update app.drivers set status = 'new', consent = false, missed_calls = 0, last_missed_on = null where id = d.id;
end $$;

create function public.list_placements(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'driverId', p.driver_id, 'driverName', p.driver_name, 'type', p.driver_type,
      'carrierName', p.carrier_name, 'offerTitle', p.offer_title, 'hiredOn', p.hired_on, 'leftOn', p.left_on, 'hasProfile', d.id is not null)
      order by p.hired_on desc, p.created_at desc), '[]')
    from app.placements p left join app.drivers d on d.id = p.driver_id where p.recruiter_id = w.id);
end $$;

-- Both sides -----------------------------------------------------------------------------

create or replace function public.move_application(p_workspace uuid, p_driver text, p_stage int) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.member_of(p_workspace); a app.applications; d app.drivers; last int;
begin
  if w.kind = 'carrier' then w := app.require_carrier(p_workspace); end if;
  select x.* into a from app.applications x join app.drivers y on y.id = x.driver_id
  where x.driver_id = p_driver and not x.declined and w.id in (y.recruiter_id, x.carrier_id) for update of x;
  if not found then raise exception 'This driver is not in the hiring pipeline.'; end if;
  select * into d from app.drivers where id = p_driver;
  last := app.last_stage(d.type);
  if p_stage not between 0 and last then raise exception 'Unknown hiring stage.'; end if;
  if p_stage = a.stage then return; end if;
  if p_stage = last then
    update app.offers set openings = openings - 1 where id = a.offer_id and openings > 0;
    a.filled := found;
    insert into app.placements (recruiter_id, carrier_id, carrier_name, offer_title, driver_id, driver_name, driver_type, hired_on)
    select d.recruiter_id, c.id, c.name, o.title, d.id, app.names(d.people), d.type, app.today()
    from app.offers o join app.workspaces c on c.id = o.carrier_id where o.id = a.offer_id;
  elsif a.hired_on is not null then
    -- Taking a hire back corrects a mistake, so it leaves no trace. See end_placement for the rest.
    if a.filled then update app.offers set openings = openings + 1 where id = a.offer_id; end if;
    a.filled := false;
    delete from app.placements where driver_id = d.id and left_on is null;
  end if;
  update app.applications set stage = p_stage, updated_by = w.name, filled = a.filled, hired_on = case when p_stage = last then app.today() end where driver_id = p_driver;
  if w.kind = 'carrier' then insert into app.access_log (carrier_id, user_id, text) values (w.id, auth.uid(), p_driver || ': hiring stage changed'); end if;
end $$;

-- Carrier --------------------------------------------------------------------------------

drop function public.decline_driver(uuid, text);
create function public.decline_driver(p_workspace uuid, p_driver text, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  if trim(coalesce(p_reason, '')) = '' then raise exception 'Give the recruiter a reason.'; end if;
  update app.applications set declined = true, decline_reason = trim(p_reason), updated_by = w.name
  where driver_id = p_driver and carrier_id = w.id and not declined and hired_on is null;
  if not found then raise exception 'This driver is not in your pipeline, or is already hired.'; end if;
  insert into app.access_log (carrier_id, user_id, text) values (w.id, auth.uid(), p_driver || ': declined');
end $$;

-- Signed-in users only. Supabase grants new functions to `anon` by default.
do $$ declare f regprocedure; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
