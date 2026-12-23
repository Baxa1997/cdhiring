-- The whole client API. Every function runs with the owner's rights, so each one starts
-- with a membership check.

create function public.me() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user', jsonb_build_object('id', u.id, 'name', p.name, 'email', u.email),
    'workspaces', coalesce((select jsonb_agg(app.workspace_json(w) order by w.kind, w.created_at, w.name)
      from app.workspaces w join app.members m on m.workspace_id = w.id where m.user_id = u.id), '[]'))
  from auth.users u join app.profiles p on p.id = u.id where u.id = auth.uid()
$$;

create function public.update_workspace(p_workspace uuid, p_patch jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.member_of(p_workspace);
begin
  update app.workspaces set name = trim(p_patch->>'name') where id = w.id;
  if w.kind = 'carrier' then
    update app.workspaces set
      base = coalesce(left(p_patch->>'base', 200), base),
      telegram = coalesce(p_patch->>'telegram', telegram), whatsapp = coalesce(p_patch->>'whatsapp', whatsapp),
      contact = (select jsonb_object_agg(k, left(coalesce(p_patch->'contact'->>k, contact->>k, ''), 200)) from unnest(array['name', 'role', 'phone', 'email']) k)
    where id = w.id;
  end if;
end $$;

-- Recruiter ------------------------------------------------------------------------------

create function public.list_drivers(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace);
begin
  return (select coalesce(jsonb_agg(app.driver_json(d) || jsonb_build_object('interested', case when d.status = 'open' then
      (select count(*) from app.interests i where i.driver_id = d.id and i.state = 'interested') else 0 end) order by d.created_at desc, d.id desc), '[]')
    from app.drivers d where d.recruiter_id = w.id);
end $$;

create function public.get_driver(p_workspace uuid, p_driver text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d app.drivers; w app.workspaces := app.require_recruiter(p_workspace); complete boolean;
begin
  select * into d from app.drivers where id = p_driver and recruiter_id = w.id;
  if not found then raise exception 'Driver not found.'; end if;
  complete := app.is_complete(d);
  return jsonb_build_object(
    'driver', app.driver_json(d),
    'publicProfile', case when complete then app.anonymous(d) end,
    'alerted', case when d.status = 'open' then to_jsonb(app.reached_carriers(d)) else '[]' end,
    'interested', case when d.status = 'open' then (
      select coalesce(jsonb_agg(jsonb_build_object('carrier', app.workspace_json(c), 'offer', app.offer_json(o), 'evaluation', e, 'canApply', app.is_hiring(o)) order by (e->>'score')::int desc, c.name), '[]')
      from app.interests i join app.offers o on o.id = i.offer_id join app.workspaces c on c.id = i.carrier_id, lateral app.evaluate(d, o) e
      where i.driver_id = d.id and i.state = 'interested') else '[]' end,
    'dedicated', case when complete then (
      select coalesce(jsonb_agg(jsonb_build_object('carrier', app.workspace_json(c), 'offer', app.offer_json(o), 'evaluation', e, 'canApply', (e->>'score')::int > 70) order by (e->>'score')::int desc, c.name), '[]')
      from app.partnerships s join app.workspaces c on c.id = s.carrier_id join app.offers o on o.carrier_id = c.id, lateral app.evaluate(d, o) e
      where s.recruiter_id = w.id and s.state = 'active' and app.suits_dedicated(d, o)) else '[]' end,
    'application', (select app.submission_json(a) from app.applications a where a.driver_id = d.id));
end $$;

create function public.import_drivers(p_workspace uuid, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace); r jsonb; n int; k text; seen text[]; added int := 0; last_id text;
begin
  if jsonb_array_length(p_rows) > 5000 then raise exception 'Import at most 5,000 rows at a time.'; end if;
  -- One import per workspace at a time, so duplicates cannot slip in side by side.
  perform pg_advisory_xact_lock(hashtextextended(w.id::text, 0));
  select coalesce(array_agg(app.phone_key(p->>'phone')), '{}') into seen from app.drivers d, jsonb_array_elements(d.people) p where d.recruiter_id = w.id;
  for r, n in select t.value, t.i from jsonb_array_elements(p_rows) with ordinality t(value, i) order by t.i loop
    k := app.phone_key(r->>'phone');
    continue when trim(coalesce(r->>'name', '')) = '' or k = '' or k = any (seen);
    seen := seen || k;
    insert into app.drivers (recruiter_id, people, profile, extra, created_at)
    -- Lists show the newest first, so later rows count as older to keep the sheet's order.
    values (w.id, jsonb_build_array(app.clean_person(r)), app.clean_profile('{}'), coalesce(r->'extra', '{}'), now() - n * interval '1 microsecond') returning id into last_id;
    added := added + 1;
  end loop;
  return jsonb_build_object('added', added, 'skipped', jsonb_array_length(p_rows) - added, 'lastId', last_id);
end $$;

create function public.update_driver(p_workspace uuid, p_driver text, p_patch jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver); was app.driver_type := d.type;
begin
  d.type := (p_patch->>'type')::app.driver_type;
  d.people := app.clean_people(p_patch->'people');
  d.profile := app.clean_profile(p_patch->'profile');
  d.consent := coalesce((p_patch->>'consent')::boolean, false);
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

create function public.delete_driver(p_workspace uuid, p_driver text) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver);
begin
  delete from app.drivers where id = d.id;
end $$;

create function app.assert_shareable(d app.drivers) returns void language plpgsql stable set search_path = '' as $$
begin
  if d.status = 'applied' then raise exception 'This driver is already submitted to a carrier.'; end if;
  if not app.is_complete(d) then raise exception 'Fill in every field first.'; end if;
  if not d.consent then raise exception 'The driver has to agree to share an anonymous profile.'; end if;
end $$;

-- Returns how many carriers can see the profile now.
create function public.open_to_work(p_workspace uuid, p_driver text) returns int language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver);
begin
  perform app.assert_shareable(d);
  update app.drivers set status = 'open', missed_calls = 0, last_missed_on = null where id = d.id;
  return cardinality(app.reached_carriers(d));
end $$;

-- p_today is the caller's calendar day: a follow-up counts only on a later day.
create function public.record_missed_call(p_workspace uuid, p_driver text, p_status text, p_today date) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver);
begin
  if d.status = 'applied' then raise exception 'This driver is already submitted to a carrier.'; end if;
  if p_status not in ('voicemail', 'not_interested', 'no_answer') then raise exception 'Unknown call outcome.'; end if;
  if abs(p_today - current_date) > 1 then raise exception 'Check the date on this device.'; end if;
  update app.drivers set
    status = p_status::app.driver_status, last_missed_on = p_today,
    missed_calls = missed_calls + case when last_missed_on = p_today then 0 else 1 end
  where id = d.id;
  delete from app.interests where driver_id = d.id;
end $$;

-- Submits the driver to one carrier and unlocks contact details for that carrier only.
create function public.apply_to_offer(p_workspace uuid, p_driver text, p_offer uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver); o app.offers; w app.workspaces := app.require_recruiter(p_workspace);
begin
  perform app.assert_shareable(d);
  select x.* into o from app.offers x join app.workspaces c on c.id = x.carrier_id where x.id = p_offer and c.verified;
  if not found or not app.is_hiring(o) then raise exception 'This offer is no longer open.'; end if;
  if not (d.status = 'open' and exists (select 1 from app.interests i where i.driver_id = d.id and i.offer_id = o.id and i.state = 'interested'))
    and not (app.suits_dedicated(d, o) and (app.evaluate(d, o)->>'score')::int > 70
      and exists (select 1 from app.partnerships s where s.recruiter_id = w.id and s.carrier_id = o.carrier_id and s.state = 'active'))
  then raise exception 'This carrier did not ask for the driver and is not a dedicated carrier.'; end if;
  update app.drivers set status = 'applied', missed_calls = 0, last_missed_on = null where id = d.id;
  insert into app.applications (driver_id, carrier_id, offer_id, updated_by, applied_on, contact_until)
  values (d.id, o.carrier_id, o.id, w.name, app.today(), app.today() + 14);
end $$;

create function public.reject_interest(p_workspace uuid, p_driver text, p_carrier uuid) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver);
begin
  update app.interests set state = 'rejected', updated_at = now() where driver_id = d.id and carrier_id = p_carrier;
end $$;

-- After a carrier's decline, or when the driver withdraws. The carrier loses access.
create function public.end_submission(p_workspace uuid, p_driver text) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver); a app.applications;
begin
  delete from app.applications where driver_id = d.id returning * into a;
  if not found then raise exception 'This driver is not submitted to a carrier.'; end if;
  if a.hired_on is not null then raise exception 'This driver is already hired.'; end if;
  insert into app.interests (driver_id, carrier_id, offer_id, state) values (d.id, a.carrier_id, a.offer_id, 'rejected')
  on conflict (driver_id, carrier_id) do update set state = 'rejected', offer_id = excluded.offer_id, updated_at = now();
  update app.drivers set status = 'open' where id = d.id;
end $$;

create function public.list_submissions(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace);
begin
  return (select coalesce(jsonb_agg(app.submission_json(a) order by a.created_at), '[]')
    from app.applications a join app.drivers d on d.id = a.driver_id where d.recruiter_id = w.id);
end $$;

create function public.list_carriers(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
      -- Chat groups are for dedicated recruiters only.
      'carrier', app.workspace_json(c) || case when s.state = 'active' then '{}' else '{"telegram":"","whatsapp":""}'::jsonb end,
      'offers', (select coalesce(jsonb_agg(app.offer_json(o) order by o.created_at), '[]') from app.offers o where o.carrier_id = c.id and app.is_hiring(o)),
      'partnership', s.state) order by c.name), '[]')
    from app.workspaces c left join app.partnerships s on s.carrier_id = c.id and s.recruiter_id = w.id
    where c.kind = 'carrier' and c.verified);
end $$;

create function public.request_partnership(p_workspace uuid, p_carrier uuid) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace);
begin
  insert into app.partnerships (recruiter_id, carrier_id) select w.id, id from app.workspaces where id = p_carrier and kind = 'carrier' and verified
  on conflict do nothing;
end $$;

-- Both sides -----------------------------------------------------------------------------

create function public.move_application(p_workspace uuid, p_driver text, p_stage int) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.member_of(p_workspace); a app.applications; t app.driver_type; last int;
begin
  if w.kind = 'carrier' then w := app.require_carrier(p_workspace); end if;
  select x.* into a from app.applications x join app.drivers d on d.id = x.driver_id
  where x.driver_id = p_driver and not x.declined and w.id in (d.recruiter_id, x.carrier_id) for update of x;
  if not found then raise exception 'This driver is not in the hiring pipeline.'; end if;
  select type into t from app.drivers where id = p_driver;
  last := app.last_stage(t);
  if p_stage not between 0 and last then raise exception 'Unknown hiring stage.'; end if;
  if p_stage = a.stage then return; end if;
  -- Hiring fills an opening, taking it back frees one.
  if p_stage = last then update app.offers set openings = greatest(openings - 1, 0) where id = a.offer_id;
  elsif a.hired_on is not null then update app.offers set openings = openings + 1 where id = a.offer_id; end if;
  update app.applications set stage = p_stage, updated_by = w.name, hired_on = case when p_stage = last then app.today() end where driver_id = p_driver;
  if w.kind = 'carrier' then insert into app.access_log (carrier_id, user_id, text) values (w.id, auth.uid(), p_driver || ': hiring stage changed'); end if;
end $$;

-- Carrier --------------------------------------------------------------------------------

create function public.list_offers(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  return (select coalesce(jsonb_agg(app.offer_json(o) order by o.created_at), '[]') from app.offers o where o.carrier_id = w.id);
end $$;

create function public.create_offer(p_workspace uuid, p_title text, p_type text) returns uuid language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace); r uuid;
begin
  insert into app.offers (carrier_id, title, type, terms) values (w.id, trim(p_title), p_type::app.driver_type, app.default_terms(p_type::app.driver_type)) returning id into r;
  return r;
end $$;

create function public.save_offer(p_workspace uuid, p_offer jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare o app.offers := app.own_offer(p_workspace, (p_offer->>'id')::uuid);
begin
  if trim(coalesce(p_offer->>'title', '')) = '' then raise exception 'Give the offer a title.'; end if;
  update app.offers set title = trim(p_offer->>'title'), active = (p_offer->>'active')::boolean, openings = (p_offer->>'openings')::int,
    type = (p_offer->>'type')::app.driver_type, terms = app.clean_terms(p_offer)
  where id = o.id;
end $$;

-- Every available driver with the offer's verdict. Internal: rows still hold contact details.
create function app.screened(o app.offers) returns table (driver app.drivers, evaluation jsonb, requested boolean) language sql stable set search_path = '' as $$
  select d, app.evaluate(d, o), coalesce(i.state = 'interested', false)
  from app.drivers d left join app.interests i on i.driver_id = d.id and i.carrier_id = o.carrier_id
  where d.status = 'open' and app.is_hiring(o) and coalesce(i.state, 'interested') = 'interested'
$$;

create function public.get_matches(p_workspace uuid, p_offer uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o app.offers := app.own_offer(p_workspace, p_offer);
begin
  return (
    with s as materialized (select x.*, app.reaches(x.evaluation) as hit from app.screened(o) x),
    blocked as (
      -- First unmet must-have, as a count only.
      select coalesce((select c->>'key' from jsonb_array_elements(evaluation->'checks') with ordinality t(c, n)
        where (c->>'must')::boolean and not (c->>'pass')::boolean order by n limit 1), 'preferences') as key, count(*) as count
      from s where not hit group by 1)
    select jsonb_build_object(
      'screened', (select count(*) from s),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('driver', app.anonymous(driver), 'evaluation', evaluation, 'requested', requested)
        order by (evaluation->>'score')::int desc, (driver).id), '[]') from s where hit),
      'blocked', (select coalesce(jsonb_agg(jsonb_build_object('key', key, 'count', count) order by count desc, key), '[]') from blocked)));
end $$;

create function public.carrier_summary(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  return (
    with o as (select x as offer from app.offers x where x.carrier_id = w.id),
    hits as materialized (select (o.offer).id as offer_id, (s.driver).id as driver_id, s.requested from o, lateral app.screened(o.offer) s where app.reaches(s.evaluation))
    select jsonb_build_object(
      'offers', (select coalesce(jsonb_agg(jsonb_build_object('offer', app.offer_json(offer),
          'total', (select count(*) from hits h where h.offer_id = (offer).id),
          'fresh', (select count(*) from hits h where h.offer_id = (offer).id and not h.requested)) order by (offer).created_at), '[]') from o),
      'newMatches', (select count(distinct driver_id) from hits where not requested),
      'requested', (select count(*) from app.interests i join app.drivers d on d.id = i.driver_id where i.carrier_id = w.id and i.state = 'interested' and d.status = 'open'),
      'inPipeline', (select count(*) from app.applications a where a.carrier_id = w.id and not a.declined and a.hired_on is null),
      'hired', (select count(*) from app.applications a where a.carrier_id = w.id and a.hired_on is not null),
      'openPositions', (select coalesce(sum((offer).openings), 0) from o where app.is_hiring(offer)),
      'partnerRequests', (select count(*) from app.partnerships p where p.carrier_id = w.id and p.state = 'pending')));
end $$;

-- The driver if this offer may see it. Everything else reads as unavailable.
create function app.visible_driver(o app.offers, p_driver text) returns app.drivers language plpgsql set search_path = '' as $$
declare d app.drivers;
begin
  perform 1 from app.drivers where id = p_driver for update;
  select (s.driver).* into d from app.screened(o) s where (s.driver).id = p_driver and app.reaches(s.evaluation);
  if not found then raise exception 'This driver is no longer available.'; end if;
  return d;
end $$;

create function public.answer_match(p_workspace uuid, p_offer uuid, p_driver text, p_state text) returns void language plpgsql security definer set search_path = '' as $$
declare o app.offers := app.own_offer(p_workspace, p_offer); d app.drivers := app.visible_driver(o, p_driver);
begin
  if p_state not in ('interested', 'passed') then raise exception 'Unknown answer.'; end if;
  insert into app.interests (driver_id, carrier_id, offer_id, state) values (d.id, o.carrier_id, o.id, p_state::app.interest_state)
  on conflict (driver_id, carrier_id) do update set offer_id = excluded.offer_id, state = excluded.state, updated_at = now();
  insert into app.access_log (carrier_id, user_id, text)
  values (o.carrier_id, auth.uid(), d.id || case p_state when 'interested' then ': contact requested for ' || o.title else ': marked not a fit' end);
end $$;

create function public.log_profile_view(p_workspace uuid, p_offer uuid, p_driver text) returns void language plpgsql security definer set search_path = '' as $$
declare o app.offers := app.own_offer(p_workspace, p_offer); d app.drivers := app.visible_driver(o, p_driver);
begin
  insert into app.access_log (carrier_id, user_id, text) values (o.carrier_id, auth.uid(), d.id || ': anonymous profile viewed');
end $$;

create function public.list_pipeline(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'application', app.application_json(a), 'offerTitle', o.title, 'recruiterName', r.name,
      'driver', jsonb_build_object('id', d.id, 'coDriverId', d.co_driver_id, 'type', d.type),
      -- Contact details end with the access period, unless the driver was hired.
      'contacts', case when a.hired_on is not null or app.today() <= a.contact_until then
        (select jsonb_agg(jsonb_build_object('name', p->>'name', 'phone', p->>'phone', 'email', p->>'email') order by n) from jsonb_array_elements(d.people) with ordinality x(p, n)) end
    ) order by a.created_at), '[]')
    from app.applications a join app.drivers d on d.id = a.driver_id join app.offers o on o.id = a.offer_id join app.workspaces r on r.id = d.recruiter_id
    where a.carrier_id = w.id and not a.declined);
end $$;

create function public.decline_driver(p_workspace uuid, p_driver text) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  update app.applications set declined = true, updated_by = w.name where driver_id = p_driver and carrier_id = w.id and not declined and hired_on is null;
  if not found then raise exception 'This driver is not in your pipeline, or is already hired.'; end if;
  insert into app.access_log (carrier_id, user_id, text) values (w.id, auth.uid(), p_driver || ': declined');
end $$;

create function public.list_partners(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('recruiterId', r.id, 'name', r.name, 'state', s.state) order by s.state, r.name), '[]')
    from app.partnerships s join app.workspaces r on r.id = s.recruiter_id where s.carrier_id = w.id);
end $$;

create function public.answer_partner(p_workspace uuid, p_recruiter uuid, p_accept boolean) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  if p_accept then update app.partnerships set state = 'active' where carrier_id = w.id and recruiter_id = p_recruiter;
  else delete from app.partnerships where carrier_id = w.id and recruiter_id = p_recruiter; end if;
end $$;

create function public.list_log(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'text', l.text) order by l.id desc), '[]')
    from (select * from app.access_log where carrier_id = w.id order by id desc limit 200) l);
end $$;

-- Signed-in users only. Supabase grants new functions to `anon` by default.
do $$ declare f regprocedure; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
