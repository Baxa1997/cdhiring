-- Internal helpers: access checks, matching and the anonymous view of a driver.

-- Hiring happens in the US; UTC would already show tomorrow's date in the evening.
create function app.today() returns date language sql stable set search_path = ''
  as $$ select (now() at time zone 'America/Chicago')::date $$;

create function app.is_team(t app.driver_type) returns boolean language sql immutable set search_path = ''
  as $$ select t in ('company_team', 'owner_team') $$;
create function app.is_owner(t app.driver_type) returns boolean language sql immutable set search_path = ''
  as $$ select t in ('owner_solo', 'owner_team') $$;
create function app.last_stage(t app.driver_type) returns int language sql immutable set search_path = ''
  as $$ select case when app.is_owner(t) then 3 else 5 end $$;

create function app.phone_key(phone text) returns text language sql immutable set search_path = ''
  as $$ select right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) $$;

-- Access ---------------------------------------------------------------------------------

create function app.member_of(p_workspace uuid) returns app.workspaces language plpgsql stable set search_path = '' as $$
declare w app.workspaces;
begin
  select x.* into w from app.workspaces x join app.members m on m.workspace_id = x.id
  where x.id = p_workspace and m.user_id = auth.uid();
  if not found then raise exception 'You are not a member of this workspace.' using errcode = '42501'; end if;
  return w;
end $$;

create function app.require_recruiter(p_workspace uuid) returns app.workspaces language plpgsql stable set search_path = '' as $$
declare w app.workspaces := app.member_of(p_workspace);
begin
  if w.kind <> 'recruiter' then raise exception 'Sign in to a recruiter workspace first.' using errcode = '42501'; end if;
  return w;
end $$;

create function app.require_carrier(p_workspace uuid) returns app.workspaces language plpgsql stable set search_path = '' as $$
declare w app.workspaces := app.member_of(p_workspace);
begin
  if w.kind <> 'carrier' then raise exception 'Sign in to a carrier workspace first.' using errcode = '42501'; end if;
  if not w.verified then raise exception 'Your company is not verified yet.' using errcode = '42501'; end if;
  return w;
end $$;

-- Locks the driver, so two actions on one driver run one after the other.
create function app.own_driver(p_workspace uuid, p_driver text) returns app.drivers language plpgsql set search_path = '' as $$
declare d app.drivers; w app.workspaces := app.require_recruiter(p_workspace);
begin
  select * into d from app.drivers where id = p_driver and recruiter_id = w.id for update;
  if not found then raise exception 'Driver not found.'; end if;
  return d;
end $$;

create function app.own_offer(p_workspace uuid, p_offer uuid) returns app.offers language plpgsql stable set search_path = '' as $$
declare o app.offers; w app.workspaces := app.require_carrier(p_workspace);
begin
  select * into o from app.offers where id = p_offer and carrier_id = w.id;
  if not found then raise exception 'Offer not found.'; end if;
  return o;
end $$;

-- Documents ------------------------------------------------------------------------------

create function app.clean_person(x jsonb) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(jsonb_populate_record(row('', '', '', null, null, '', '', '', '', '', null)::app.person, jsonb_strip_nulls(x)))
$$;
create function app.clean_people(x jsonb) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(app.clean_person(e) order by n), '[]') from jsonb_array_elements(x) with ordinality t(e, n)
$$;
create function app.clean_profile(x jsonb) returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(jsonb_populate_record(row('{}', '', null, '', null, null, '', '{}', null, '', '', '', '{}', '')::app.profile, jsonb_strip_nulls(x)))
$$;

create function app.default_terms(t app.driver_type) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'classes', '["A"]'::jsonb, 'loads', '["Dry van"]'::jsonb, 'minExpMonths', 24, 'minAge', 23, 'cdlStates', '[]'::jsonb, 'homeStates', '[]'::jsonb,
    'mvr', 'Yes', 'sap', '["No"]'::jsonb, 'psp', 'Yes', 'endorsements', '[]'::jsonb,
    'pay', case when app.is_owner(t) then 85 else 0.65 end, 'payUnit', case when app.is_owner(t) then '% of gross' else '$ per mile' end,
    'miles', case when app.is_team(t) then 5200 else 2800 end, 'otr', 2, 'neededBy', (app.today() + 45)::text,
    'routes', '["OTR","Regional"]'::jsonb, 'minTruckYear', 2016, 'plate', 'No',
    'levels', '{"loads":"must","exp":"must","age":"must","cdl":"must","home":"must","mvr":"must","sap":"must","psp":"pref","endorsements":"off",
      "pay":"pref","miles":"pref","otr":"pref","ready":"pref","routes":"pref","truck":"must","plate":"pref"}'::jsonb)
$$;

create function app.clean_terms(x jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare r jsonb := to_jsonb(jsonb_populate_record(null::app.terms, x));
begin
  if exists (select 1 from jsonb_each(r) where value = 'null') then raise exception 'Fill in every requirement.'; end if;
  if r->>'neededBy' !~ '^(\d{4}-\d{2}-\d{2})?$' then raise exception 'Enter a valid date.'; end if;
  if jsonb_array_length(r->'classes') = 0 then raise exception 'Choose at least one CDL class.'; end if;
  if (select count(*) from jsonb_each_text(app.default_terms('company_solo')->'levels') k
      where r->'levels'->>k.key in ('must', 'pref', 'off')) <> 16 then
    raise exception 'Choose how much each requirement matters.';
  end if;
  return r;
end $$;

-- Mirrors progress() in src/domain/driver.ts, which drives the form.
create function app.is_complete(d app.drivers) returns boolean language sql stable set search_path = '' as $$
  select d.type is not null
    and jsonb_array_length(d.people) = case when app.is_team(d.type) then 2 else 1 end
    and not exists (
      select 1 from jsonb_array_elements(d.people) p, jsonb_each(p) f
      where f.key <> 'expMonths' and (f.value = 'null' or trim(f.value #>> '{}') = ''))
    and not exists (
      select 1 from jsonb_each(d.profile) f
      where (app.is_owner(d.type) or f.key not in ('truckYear', 'plate', 'laneNotes'))
        and (f.value in ('null', '[]') or trim(f.value #>> '{}') = ''))
$$;

-- Matching -------------------------------------------------------------------------------

create function app.overlaps(wanted text[], has text[]) returns boolean language sql immutable set search_path = ''
  as $$ select cardinality(wanted) = 0 or wanted && has $$;

-- Rule-based fit. Must-haves weigh double; missing one makes the driver ineligible, and so
-- does missing more than a quarter of the preferences. In a team both drivers have to pass.
create function app.evaluate(d app.drivers, o app.offers) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  p app.profile := jsonb_populate_record(null::app.profile, d.profile);
  t app.terms := jsonb_populate_record(null::app.terms, o.terms);
  result jsonb;
begin
  with team as (
    select
      bool_and(coalesce("expYears", 0) * 12 + coalesce("expMonths", 0) >= t."minExpMonths") as exp,
      bool_and(age >= t."minAge") as age,
      bool_and(app.overlaps(t."cdlStates", array["cdlState"])) as cdl,
      bool_and(app.overlaps(t."homeStates", array[home])) as home,
      bool_and(t.mvr <> 'Yes' or mvr = 'Yes') as mvr,
      bool_and(app.overlaps(t.sap, array[sap])) as sap,
      bool_and(t.psp <> 'Yes' or psp = 'Yes') as psp
    from jsonb_populate_recordset(null::app.person, d.people)
  ), checks as (
    select n, key, coalesce(pass, false) as pass, coalesce(t.levels->>key, 'must') as level
    from team, lateral (values
      (1, 'type', d.type = o.type), (2, 'class', p.cls = any (t.classes)), (3, 'loads', app.overlaps(t.loads, p.loads)),
      (4, 'exp', team.exp), (5, 'age', team.age), (6, 'cdl', team.cdl), (7, 'home', team.home), (8, 'mvr', team.mvr),
      (9, 'sap', team.sap), (10, 'psp', team.psp), (11, 'endorsements', t.endorsements <@ p.endorsements),
      (12, 'pay', p."payUnit" = t."payUnit" and p.pay <= t.pay), (13, 'miles', p.miles <= t.miles), (14, 'otr', p.otr >= t.otr),
      (15, 'ready', t."neededBy" = '' or (p."readyDate" <> '' and p."readyDate" collate "C" <= t."neededBy")),
      (16, 'routes', app.overlaps(t.routes, p.routes)),
      (17, 'truck', p."truckYear" >= t."minTruckYear"), (18, 'plate', t.plate <> 'Yes' or p.plate = 'Yes')
    ) v(n, key, pass)
    where app.is_owner(o.type) or key not in ('truck', 'plate')
  ), totals as (
    select
      count(*) filter (where level = 'must') as must, count(*) filter (where level = 'must' and pass) as must_met,
      count(*) filter (where level = 'pref') as pref, count(*) filter (where level = 'pref' and pass) as pref_met,
      jsonb_agg(jsonb_build_object('key', key, 'must', level = 'must', 'pass', pass) order by n) filter (where level <> 'off') as list
    from checks
  )
  select jsonb_build_object(
    'checks', list,
    'eligible', must_met = must and (pref = 0 or pref_met::numeric / pref >= 0.75),
    'score', round((2 * must_met + pref_met)::numeric / (2 * must + pref) * 100)
  ) into result from totals;
  return result;
end $$;

create function app.is_hiring(o app.offers) returns boolean language sql immutable set search_path = ''
  as $$ select o.active and o.openings > 0 $$;
-- Open-to-work profiles reach a carrier at 90% fit or better.
create function app.reaches(e jsonb) returns boolean language sql immutable set search_path = ''
  as $$ select (e->>'eligible')::boolean and (e->>'score')::int >= 90 $$;
-- Dedicated carriers may accept a near miss, but never another driver type or freight.
create function app.suits_dedicated(d app.drivers, o app.offers) returns boolean language sql stable set search_path = '' as $$
  select app.is_hiring(o) and o.type = d.type
    and app.overlaps((jsonb_populate_record(null::app.terms, o.terms)).loads, (jsonb_populate_record(null::app.profile, d.profile)).loads)
$$;

-- Carriers whose offers an open-to-work driver reaches right now.
create function app.reached_carriers(d app.drivers) returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct w.name), '{}')
  from app.offers o join app.workspaces w on w.id = o.carrier_id
  where w.verified and app.is_hiring(o) and o.type = d.type and app.reaches(app.evaluate(d, o))
$$;

-- Privacy --------------------------------------------------------------------------------

-- Hides emails, phone numbers and the drivers' own names in free text.
create function app.scrub(txt text, people jsonb) returns text language plpgsql immutable set search_path = '' as $$
declare n text;
begin
  txt := regexp_replace(txt, '\S+@\S+', '[hidden]', 'g');
  txt := regexp_replace(txt, '\+?\(?\d[\d\s().-]{6,}\d', '[hidden]', 'g');
  for n in select distinct part from jsonb_array_elements(people) p, regexp_split_to_table(p->>'name', '[^[:alnum:]]+') part where length(part) > 2 loop
    txt := regexp_replace(txt, '\m' || n || '\M', '[hidden]', 'gi');
  end loop;
  return txt;
end $$;

-- The only form in which a driver may reach a carrier before the recruiter applies.
create function app.anonymous(d app.drivers) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'coDriverId', d.co_driver_id, 'type', d.type,
    'people', (select jsonb_agg(p || '{"name":"","phone":"","email":""}' order by n) from jsonb_array_elements(d.people) with ordinality x(p, n)),
    'profile', d.profile || jsonb_build_object('timeOff', app.scrub(d.profile->>'timeOff', d.people), 'laneNotes', app.scrub(d.profile->>'laneNotes', d.people)))
$$;

-- JSON for the client --------------------------------------------------------------------

create function app.workspace_json(w app.workspaces) returns jsonb language sql stable set search_path = '' as $$
  select case w.kind when 'recruiter' then jsonb_build_object('kind', w.kind, 'id', w.id, 'name', w.name)
  else jsonb_build_object('kind', w.kind, 'id', w.id, 'name', w.name, 'usdot', w.usdot, 'mc', w.mc, 'verified', w.verified, 'base', w.base,
    'contact', w.contact, 'telegram', w.telegram, 'whatsapp', w.whatsapp, 'lease', w.lease) end
$$;
create function app.driver_json(d app.drivers) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'coDriverId', d.co_driver_id, 'type', d.type, 'people', d.people, 'profile', d.profile, 'extra', d.extra,
    'consent', d.consent, 'status', d.status, 'missedCalls', d.missed_calls, 'lastMissedOn', d.last_missed_on)
$$;
create function app.offer_json(o app.offers) returns jsonb language sql stable set search_path = '' as $$
  select o.terms || jsonb_build_object('id', o.id, 'title', o.title, 'active', o.active, 'openings', o.openings, 'type', o.type)
$$;
create function app.application_json(a app.applications) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('driverId', a.driver_id, 'stage', a.stage, 'updatedBy', a.updated_by, 'declined', a.declined,
    'appliedOn', a.applied_on, 'contactUntil', a.contact_until, 'hiredOn', a.hired_on)
$$;
create function app.submission_json(a app.applications) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('application', app.application_json(a), 'carrierName', w.name, 'offerTitle', o.title,
    'driver', jsonb_build_object('id', d.id, 'type', d.type, 'phone', d.people->0->>'phone',
      'name', (select string_agg(p->>'name', ' & ' order by n) from jsonb_array_elements(d.people) with ordinality x(p, n))))
  from app.drivers d, app.workspaces w, app.offers o where d.id = a.driver_id and w.id = a.carrier_id and o.id = a.offer_id
$$;
