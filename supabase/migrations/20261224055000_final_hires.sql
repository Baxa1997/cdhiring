-- A carrier can no longer take back a hire. Otherwise the same as before.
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
  -- Undoing a hire removes the placement, which is the recruiter's proof for the fee.
  if a.hired_on is not null and w.id <> d.recruiter_id then raise exception 'Only the recruiter can undo a hire.'; end if;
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
