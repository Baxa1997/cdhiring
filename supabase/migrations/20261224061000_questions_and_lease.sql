-- A carrier can ask about a driver before it requests the contact, and the recruiter answers
-- in the app. Carriers can also publish a lease offer for drivers without a truck.

create table app.questions (
  id uuid primary key default gen_random_uuid(),
  driver_id text not null references app.drivers on delete cascade,
  carrier_id uuid not null references app.workspaces on delete cascade,
  offer_id uuid not null references app.offers on delete cascade,
  question text not null check (question <> ''),
  asked_at timestamptz not null default clock_timestamp(),
  -- Stored without names and contact details, so the recruiter sees what the carrier gets.
  answer text check (answer <> ''),
  -- The carrier opened the profile after the answer.
  seen boolean not null default false
);
-- One open question per carrier and driver.
create unique index on app.questions (driver_id, carrier_id) where answer is null;
create index on app.questions (driver_id);
create index on app.questions (carrier_id);
create index on app.questions (offer_id);
alter table app.questions enable row level security;

-- Once the profile is taken back, the questions are over too. They stay after a missed call,
-- because that may have been the call to ask the driver.
create function app.drop_questions() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from app.questions where driver_id = new.id;
  return null;
end $$;
create trigger drop_questions after update of status on app.drivers for each row
  when (new.status in ('new', 'not_interested') and old.status <> new.status) execute function app.drop_questions();

create function app.question_json(q app.questions) returns jsonb language sql stable set search_path = ''
  as $$ select jsonb_build_object('id', q.id, 'question', q.question, 'askedAt', q.asked_at, 'answer', q.answer) $$;

-- What the recruiter sees: nothing from carriers that passed or were rejected, and nothing
-- while the driver is submitted, because no other carrier sees the profile then.
create function app.questions_about(d app.drivers) returns setof app.questions language sql stable set search_path = '' as $$
  select q.* from app.questions q left join app.interests i on i.driver_id = q.driver_id and i.carrier_id = q.carrier_id
  where q.driver_id = d.id and d.status <> 'applied' and coalesce(i.state, 'interested') = 'interested'
$$;

-- Carrier --------------------------------------------------------------------------------

create function public.ask_question(p_workspace uuid, p_offer uuid, p_driver text, p_question text) returns void language plpgsql security definer set search_path = '' as $$
declare o app.offers := app.own_offer(p_workspace, p_offer); d app.drivers := app.visible_driver(o, p_driver); q text := trim(coalesce(p_question, ''));
begin
  if length(q) not between 1 and 500 then raise exception 'Write a question of up to 500 characters.'; end if;
  if exists (select 1 from app.questions x where x.driver_id = d.id and x.carrier_id = o.carrier_id and x.answer is null) then
    raise exception 'Your last question about this driver is still waiting for an answer.';
  end if;
  insert into app.questions (driver_id, carrier_id, offer_id, question) values (d.id, o.carrier_id, o.id, q);
  insert into app.access_log (carrier_id, user_id, text) values (o.carrier_id, auth.uid(), d.id || ': question sent to the recruiter');
end $$;

create function public.read_answers(p_workspace uuid, p_driver text) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  update app.questions set seen = true where driver_id = p_driver and carrier_id = w.id and answer is not null and not seen;
end $$;

-- Null removes the offer. Recruiters see it in the carrier directory.
create function public.save_lease(p_workspace uuid, p_lease jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  w app.workspaces := app.require_carrier(p_workspace);
  weekly numeric := round((p_lease->>'weekly')::numeric, 2);
  term text := trim(coalesce(p_lease->>'term', ''));
  note text := trim(coalesce(p_lease->>'note', ''));
begin
  if coalesce(jsonb_typeof(p_lease), 'null') <> 'null' then
    if weekly is null or weekly not between 1 and 10000 then raise exception 'Enter a weekly payment between $1 and $10,000.'; end if;
    if length(term) not between 1 and 100 then raise exception 'Enter how long the lease runs.'; end if;
    if length(note) > 1000 then raise exception 'Keep the details under 1,000 characters.'; end if;
    p_lease := jsonb_build_object('weekly', weekly, 'term', term, 'note', note);
  else p_lease := null; end if;
  update app.workspaces set lease = p_lease where id = w.id;
end $$;

-- As before, and now with the carrier's questions and the answers.
create or replace function public.get_matches(p_workspace uuid, p_offer uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('driver', app.anonymous(driver), 'evaluation', evaluation, 'requested', requested,
          'questions', (select coalesce(jsonb_agg(app.question_json(q) || jsonb_build_object('answer', app.scrub(q.answer, (driver).people), 'fresh', q.answer is not null and not q.seen) order by q.asked_at desc), '[]')
            from app.questions q where q.driver_id = (driver).id and q.carrier_id = o.carrier_id))
        order by (evaluation->>'score')::int desc, (driver).id), '[]') from s where hit),
      'blocked', (select coalesce(jsonb_agg(jsonb_build_object('key', key, 'count', count) order by count desc, key), '[]') from blocked)));
end $$;

create or replace function public.carrier_summary(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_carrier(p_workspace);
begin
  return (
    with o as (select x as offer from app.offers x where x.carrier_id = w.id),
    hits as materialized (select (o.offer).id as offer_id, (s.driver).id as driver_id, s.requested,
        exists (select 1 from app.questions q where q.driver_id = (s.driver).id and q.carrier_id = w.id and q.answer is not null and not q.seen) as answered
      from o, lateral app.screened(o.offer) s where app.reaches(s.evaluation))
    select jsonb_build_object(
      'offers', (select coalesce(jsonb_agg(jsonb_build_object('offer', app.offer_json(offer),
          'total', (select count(*) from hits h where h.offer_id = (offer).id),
          'fresh', (select count(*) from hits h where h.offer_id = (offer).id and not h.requested),
          'answers', (select count(*) from hits h where h.offer_id = (offer).id and h.answered)) order by (offer).created_at), '[]') from o),
      'newMatches', (select count(distinct driver_id) from hits where not requested),
      'newAnswers', (select count(distinct driver_id) from hits where answered),
      'requested', (select count(*) from app.interests i join app.drivers d on d.id = i.driver_id where i.carrier_id = w.id and i.state = 'interested' and d.status = 'open'),
      'inPipeline', (select count(*) from app.applications a where a.carrier_id = w.id and not a.declined and a.hired_on is null),
      'hired', (select count(*) from app.applications a where a.carrier_id = w.id and a.hired_on is not null),
      'openPositions', (select coalesce(sum((offer).openings), 0) from o where app.is_hiring(offer)),
      'partnerRequests', (select count(*) from app.partnerships p where p.carrier_id = w.id and p.state = 'pending')));
end $$;

-- Recruiter ------------------------------------------------------------------------------

-- Answering again corrects the answer, and the carrier sees it as new.
create function public.answer_question(p_workspace uuid, p_question uuid, p_answer text) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace); d app.drivers; a text := trim(coalesce(p_answer, ''));
begin
  select x.* into d from app.drivers x join app.questions q on q.driver_id = x.id where q.id = p_question and x.recruiter_id = w.id for update of x;
  if not found then raise exception 'This question is no longer open.'; end if;
  if length(a) not between 1 and 1000 then raise exception 'Write an answer of up to 1,000 characters.'; end if;
  update app.questions set answer = app.scrub(a, d.people), seen = false where id = p_question;
end $$;

-- As before, and now with the questions.
create or replace function public.list_drivers(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace);
begin
  return (select coalesce(jsonb_agg(app.driver_json(d) || jsonb_build_object('interested', case when d.status = 'open' then
      (select count(*) from app.interests i where i.driver_id = d.id and i.state = 'interested') else 0 end,
      'questions', case when d.status = 'open' then (select count(*) from app.questions_about(d) q where q.answer is null) else 0 end) order by d.created_at desc, d.id desc), '[]')
    from app.drivers d where d.recruiter_id = w.id);
end $$;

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
    'questions', (select coalesce(jsonb_agg(app.question_json(q) || jsonb_build_object('carrierId', c.id, 'carrierName', c.name, 'offerTitle', o.title)
        order by q.answer is not null, q.asked_at desc), '[]')
      from app.questions_about(d) q join app.workspaces c on c.id = q.carrier_id join app.offers o on o.id = q.offer_id),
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

-- Signed-in users only. Supabase grants new functions to `anon` by default.
do $$ declare f regprocedure; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
