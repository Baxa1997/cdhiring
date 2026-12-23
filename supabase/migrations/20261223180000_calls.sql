-- Calls and notes about a driver. Only the recruiter's company reads them: no function
-- for carriers may return anything from this table.

create table app.calls (
  id bigint generated always as identity primary key,
  driver_id text not null references app.drivers on delete cascade,
  user_id uuid references auth.users on delete set null,
  at timestamptz not null default now(),
  -- Only for calls that did not work out. A note alone means the driver was reached.
  outcome text check (outcome in ('voicemail', 'not_interested', 'no_answer')),
  note text not null default '' check (length(note) <= 2000),
  check (outcome is not null or note <> '')
);
create index on app.calls (driver_id, id desc);
alter table app.calls enable row level security;

create function public.list_calls(p_workspace uuid, p_driver text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace);
begin
  perform 1 from app.drivers where id = p_driver and recruiter_id = w.id;
  if not found then raise exception 'Driver not found.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'at', c.at, 'outcome', c.outcome, 'note', c.note, 'author', p.name, 'mine', coalesce(c.user_id = auth.uid(), false)) order by c.id desc), '[]')
    from app.calls c left join app.profiles p on p.id = c.user_id where c.driver_id = p_driver);
end $$;

create function public.add_note(p_workspace uuid, p_driver text, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare d app.drivers := app.own_driver(p_workspace, p_driver);
begin
  if trim(coalesce(p_note, '')) = '' then raise exception 'Write a note first.'; end if;
  insert into app.calls (driver_id, user_id, note) values (d.id, auth.uid(), trim(p_note));
end $$;

-- An empty note removes the entry, but a missed call stays in the history.
create function public.edit_note(p_workspace uuid, p_call bigint, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.require_recruiter(p_workspace); c app.calls;
begin
  select x.* into c from app.calls x join app.drivers d on d.id = x.driver_id where x.id = p_call and d.recruiter_id = w.id for update of x;
  if not found then raise exception 'This note was deleted.'; end if;
  if c.user_id is distinct from auth.uid() then raise exception 'Only the author can change a note.'; end if;
  if trim(coalesce(p_note, '')) = '' and c.outcome is null then delete from app.calls where id = c.id;
  else update app.calls set note = trim(coalesce(p_note, '')) where id = c.id; end if;
end $$;

-- As before, and now each missed call also goes into the history.
drop function public.record_missed_call(uuid, text, text, date);
create function public.record_missed_call(p_workspace uuid, p_driver text, p_status text, p_today date, p_note text default '') returns void language plpgsql security definer set search_path = '' as $$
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
  insert into app.calls (driver_id, user_id, outcome, note) values (d.id, auth.uid(), p_status, trim(coalesce(p_note, '')));
end $$;

-- Signed-in users only. Supabase grants new functions to `anon` by default.
do $$ declare f regprocedure; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
