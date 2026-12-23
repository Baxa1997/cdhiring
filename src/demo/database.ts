import { PGlite } from '@electric-sql/pglite'
import seed from '../../supabase/seed.sql?raw'

/**
 * The demo database: the real migrations and sample data in a Postgres that runs inside
 * the browser. The demo therefore follows the same rules as Supabase.
 */
const migrations = Object.entries(import.meta.glob<string>('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }))
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, sql]) => sql)

/** The parts of a Supabase project the migrations and sample data rely on. */
const supabaseStub = `
  create role anon; create role authenticated;
  create schema auth; create schema extensions;
  create table auth.users (
    instance_id uuid, id uuid primary key default gen_random_uuid(), aud text, role text, email text unique, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change text, email_change_token_new text);
  create table auth.identities (id uuid primary key, user_id uuid references auth.users on delete cascade, provider_id text, provider text,
    identity_data jsonb, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  -- Stand-ins for pgcrypto, which would add a megabyte to the download.
  create function extensions.gen_salt(text, int default 0) returns text language sql volatile as $$ select replace(gen_random_uuid()::text, '-', '') $$;
  create function extensions.crypt(password text, salt text) returns text language sql immutable
    as $$ select left(salt, 32) || encode(sha256(convert_to(left(salt, 32) || password, 'UTF8')), 'hex') $$;
`
/** All rows as one JSON document, to keep them between visits. */
const snapshots = `
  create schema demo;
  create table demo.info (version int);
  insert into demo.info values (0);
  create function demo.tables() returns setof regclass language sql as $$
    select oid::regclass from pg_class where relkind = 'r' and (relnamespace = 'app'::regnamespace or oid in ('auth.users'::regclass, 'demo.info'::regclass)) $$;
  create function demo.snapshot() returns jsonb language plpgsql as $$
  declare t regclass; r jsonb; result jsonb := '{}';
  begin
    for t in select demo.tables() loop
      execute format('select coalesce(jsonb_agg(x), ''[]'') from %s x', t) into r;
      result := result || jsonb_build_object(t::text, r);
    end loop;
    return jsonb_build_object('version', (select version::text from demo.info), 'driverNumber', nextval('app.driver_number'), 'tables', result);
  end $$;
  create function demo.restore(s jsonb) returns void language plpgsql as $$
  declare t regclass;
  begin
    -- No triggers or foreign keys: the rows are already complete and in no special order.
    set local session_replication_role = replica;
    delete from demo.info;
    for t in select demo.tables() loop
      execute format('insert into %s overriding system value select * from jsonb_populate_recordset(null::%s, $1)', t, t) using s->'tables'->(t::text);
    end loop;
    perform setval('app.driver_number', (s->>'driverNumber')::bigint);
    perform setval(pg_get_serial_sequence('app.access_log', 'id'), (select coalesce(max(id), 0) + 1 from app.access_log));
    perform setval(pg_get_serial_sequence('app.calls', 'id'), (select coalesce(max(id), 0) + 1 from app.calls));
  end $$;
`
const schema = [supabaseStub, ...migrations, snapshots].join('\n')
const version = [...schema, ...seed].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 0)

/** Opens the database in memory, with the saved rows or else the sample data. */
export async function openDatabase(saved?: unknown) {
  const db = new PGlite()
  await db.exec(schema)
  // A snapshot from another version of the app may not fit. Demo data is disposable.
  if ((saved as { version?: string } | undefined)?.version === String(version)) {
    try {
      await db.query('select demo.restore($1)', [saved])
      return db
    } catch (e) {
      console.warn('Demo data could not be read, starting over.', e)
    }
  }
  await db.exec(seed)
  await db.query('update demo.info set version = $1', [version])
  return db
}
