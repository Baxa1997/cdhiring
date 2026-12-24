-- The check of a carrier covers its name, so only an administrator can change it.

create or replace function public.update_workspace(p_workspace uuid, p_patch jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare w app.workspaces := app.member_of(p_workspace);
begin
  if w.kind = 'recruiter' then
    update app.workspaces set name = trim(p_patch->>'name') where id = w.id;
    return;
  end if;
  if trim(p_patch->>'name') <> w.name then raise exception 'Only cdlhiring.ai can change the name of a carrier.'; end if;
  update app.workspaces set
    base = coalesce(left(p_patch->>'base', 200), base),
    telegram = coalesce(p_patch->>'telegram', telegram), whatsapp = coalesce(p_patch->>'whatsapp', whatsapp),
    contact = (select jsonb_object_agg(k, left(coalesce(p_patch->'contact'->>k, contact->>k, ''), 200)) from unnest(array['name', 'role', 'phone', 'email']) k)
  where id = w.id;
end $$;

create function public.admin_rename(p_company uuid, p_name text) returns void language plpgsql security definer set search_path = '' as $$
declare new_name text := trim(coalesce(p_name, ''));
begin
  perform app.require_admin();
  if length(new_name) not between 1 and 200 then raise exception 'Enter a name of up to 200 characters.'; end if;
  update app.workspaces set name = new_name where id = p_company and kind = 'carrier';
  if not found then raise exception 'This company no longer exists.'; end if;
end $$;

-- Signed-in users only. Supabase grants new functions to `anon` by default.
do $$ declare f regprocedure; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
