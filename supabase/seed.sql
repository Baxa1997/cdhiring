-- Sample data for the local database. Every person and company is made up.
-- `supabase db push` does not run this file. Do not run it on a production project:
-- it creates a login with a public password.

create or replace function pg_temp.usr(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

-- Only the demo account has a password. The others are there to be seen.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new)
select '00000000-0000-0000-0000-000000000000', pg_temp.usr(n), 'authenticated', 'authenticated', email,
  case when n = 1 then extensions.crypt('demo1234', extensions.gen_salt('bf')) else '' end, now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('name', name), now(), now(), '', '', '', ''
from (values (1, 'demo@example.com', 'Demo User'), (2, 'kim@roadway.example', 'Kim Park'), (3, 'riley@lone-pine.example', 'Riley Stone'), (4, 'office@northline-llc.example', 'J. Pike')) v(n, email, name)
on conflict (id) do nothing;
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select id, id, id::text, 'email', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now(), now()
from auth.users where id in (select pg_temp.usr(n) from generate_series(1, 4) n)
on conflict do nothing;
update app.profiles set admin = true where id = pg_temp.usr(1);

create or replace function pg_temp.ws(n int) returns uuid language sql as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.offer(n int) returns uuid language sql as $$ select ('00000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid $$;

insert into app.workspaces (id, kind, name, contact) values (pg_temp.ws(0), 'recruiter', 'Roadway Recruiting', '{"name":"Demo User","role":"","phone":"","email":"demo@example.com"}');
insert into app.workspaces (id, kind, name, base, verified, usdot, mc, contact, telegram, whatsapp, lease)
select pg_temp.ws(n), 'carrier', name, base, true, '000000' || n, '000' || n || n || n,
  jsonb_build_object('name', contact, 'role', role, 'phone', '(555) 555-01' || n || n, 'email', 'hiring@' || slug || '.example'),
  'https://t.me/example_' || slug, 'https://chat.whatsapp.com/example-' || slug, lease::jsonb
from (values
  (1, 'Northline Freight', 'northline-freight', 'Nashville, TN', 'Jordan Pike', 'Driver recruiting manager', null),
  (2, 'Blue Mesa Carriers', 'blue-mesa-carriers', 'Dallas, TX', 'Alma Reyes', 'Fleet manager', null),
  (3, 'Harbor Team Lines', 'harbor-team-lines', 'Savannah, GA', 'Chris Doyle', 'Team operations lead', null),
  (4, 'Prairie Lease-On', 'prairie-lease-on', 'Omaha, NE', 'Dale Whitman', 'Owner operator desk',
    '{"weekly":420,"term":"12 months","note":"Truck and trailer provided. Weekly payment is taken from the settlement."}'),
  (5, 'Summit Flatbed', 'summit-flatbed', 'Denver, CO', 'Mia Larsen', 'Recruiting lead',
    '{"weekly":390,"term":"18 months","note":"Lease-purchase on a flatbed tractor. Ownership after the last payment."}'),
  (6, 'Fresh Start Transport', 'fresh-start-transport', 'Columbus, OH', 'Sam Okafor', 'Second-chance hiring', null)
) v(n, name, slug, base, contact, role, lease);
-- Two carriers wait for approval. The second one uses Northline's USDOT number.
insert into app.workspaces (id, kind, name, usdot, mc, contact, created_at)
select pg_temp.ws(n), 'carrier', name, usdot, mc, jsonb_build_object('name', contact, 'role', '', 'phone', '', 'email', email), now() - ago::interval
from (values
  (7, 'Lone Pine Transport', '0000007', '000777', 'Riley Stone', 'riley@lone-pine.example', '5 hours'),
  (8, 'Northline Freight LLC', '0000001', '000888', 'J. Pike', 'office@northline-llc.example', '1 day')
) v(n, name, usdot, mc, contact, email, ago);
insert into app.members select pg_temp.usr(1), id from app.workspaces where id in (select pg_temp.ws(n) from generate_series(0, 6) n);
insert into app.members values (pg_temp.usr(2), pg_temp.ws(0)), (pg_temp.usr(3), pg_temp.ws(7)), (pg_temp.usr(4), pg_temp.ws(8));
insert into app.invites (workspace_id, email) values (pg_temp.ws(0), 'lee@roadway.example');

insert into app.offers (id, carrier_id, title, type, openings, terms)
select pg_temp.offer(n), pg_temp.ws(w), title, t::app.driver_type, openings, app.default_terms(t::app.driver_type) || terms::jsonb
from (values
  (1, 1, 'OTR dry van and reefer', 'company_solo', 3, '{"loads":["Dry van","Reefer"],"minExpMonths":12,"sap":["No","Completed"]}'),
  (2, 1, 'Dry van teams', 'company_team', 1, '{"minExpMonths":12,"pay":0.72}'),
  (3, 2, 'Regional reefer, South', 'company_solo', 2, '{"loads":["Reefer"],"cdlStates":["TX","OK","AR","LA","NM"],"homeStates":["TX","OK","AR","LA","NM"]}'),
  (4, 3, 'Amazon and dry van teams', 'company_team', 4, '{"loads":["Amazon","Dry van"],"minExpMonths":12,"minAge":21,"pay":0.8,"sap":["No","Completed"]}'),
  (5, 4, 'Owner operators, 88% of gross', 'owner_solo', 5, '{"loads":["Dry van","Reefer","Flatbed"],"minAge":25,"pay":88,"miles":3000}'),
  (6, 4, 'Owner operator teams', 'owner_team', 2, '{"loads":["Dry van","Reefer"],"minAge":25,"pay":88}'),
  (7, 5, 'Flatbed company driver', 'company_solo', 2, '{"loads":["Flatbed","Stepdeck","Conestoga"],"pay":0.68,"sap":["No","Completed"]}'),
  (8, 5, 'Flatbed lease-on', 'owner_solo', 2, '{"loads":["Flatbed","Stepdeck","Conestoga"]}'),
  (9, 6, 'Dry van, SAP drivers welcome', 'company_solo', 6, '{"classes":["A","B"],"minExpMonths":6,"minAge":21,"pay":0.55,"sap":["No","Step 6","Completed"]}')
) v(n, w, title, t, openings, terms) order by n;

-- `ready` drivers get a complete profile, the others only what an imported lead has.
insert into app.drivers (id, co_driver_id, recruiter_id, type, people, profile, extra, consent, status, missed_calls, last_missed_on, created_at)
select 'DRV-' || id, 'DRV-' || co, pg_temp.ws(0), t::app.driver_type,
  (select jsonb_agg(app.clean_person(case when t is null then p else
      '{"expYears":4,"expMonths":0,"home":"TX","cdlState":"TX","mvr":"Yes","sap":"No","psp":"Yes","age":36}'::jsonb || p end) order by i) from jsonb_array_elements(people::jsonb) with ordinality x(p, i)),
  app.clean_profile(case when t is null then '{}' else jsonb_build_object(
    'loads', '["Dry van","Reefer"]'::jsonb, 'cls', 'A', 'miles', case when t like '%team' then 5000 else 2600 end, 'otr', 3, 'timeOff', '4 days after 3 weeks',
    'endorsements', '["None"]'::jsonb, 'routes', '["OTR","Regional"]'::jsonb, 'readyDate', (current_date + 10)::text)
    || case when t like 'owner%' then '{"pay":85,"payUnit":"% of gross","tax":"1099","truckYear":2021,"plate":"Yes","laneNotes":"Prefers Southeast and Midwest lanes"}'::jsonb
       else '{"pay":0.62,"payUnit":"$ per mile","tax":"W2"}' end || profile::jsonb end),
  extra::jsonb, status in ('open', 'applied'), status::app.driver_status, missed, case when missed > 0 then current_date - 2 end, now() - id * interval '1 second'
from (values
  (9001, null, 'company_solo', '[{"name":"Marcus Hill","phone":"(214) 555-0142","email":"marcus@example.com"}]', '{}', '{"Source":"Facebook"}', 'new', 0),
  (9002, null, null, '[{"name":"Dana Ortiz","phone":"(404) 555-0167","email":"dana@example.com","home":"GA"}]', '{}', '{"Source":"Referral"}', 'new', 0),
  (9003, null, null, '[{"name":"Sergey Kim","phone":"(312) 555-0119","home":"IL"}]', '{}', '{"Source":"Job board"}', 'new', 0),
  (9004, null, 'company_solo', '[{"name":"Andre Brooks","phone":"(901) 555-0183","email":"andre@example.com"}]', '{}', '{}', 'open', 0),
  (9005, null, 'company_solo', '[{"name":"Lena Fox","phone":"(918) 555-0128","email":"lena@example.com","expYears":7,"home":"OK","cdlState":"OK","age":47}]', '{"loads":["Reefer"],"pay":0.6}', '{}', 'open', 0),
  (9006, null, 'owner_solo', '[{"name":"Victor Hayes","phone":"(615) 555-0190","email":"victor@example.com","home":"TN","cdlState":"TN"}]', '{"loads":["Flatbed","Stepdeck"],"pay":84}', '{}', 'open', 0),
  (9007, 9008, 'company_team', '[{"name":"Maria Lopez","phone":"(480) 555-0102","email":"maria@example.com","home":"GA","cdlState":"GA"},{"name":"Daniel Lopez","phone":"(480) 555-0103","email":"daniel@example.com","home":"GA","cdlState":"GA","age":33}]', '{"loads":["Amazon","Dry van"],"pay":0.7}', '{}', 'open', 0),
  (9009, null, null, '[{"name":"Luis Romero","phone":"(602) 555-0175","email":"luis@example.com","home":"AZ"}]', '{}', '{}', 'voicemail', 1),
  (9010, null, null, '[{"name":"Priya Nair","phone":"(713) 555-0126","email":"priya@example.com","home":"TX"}]', '{}', '{}', 'no_answer', 2),
  (9011, null, 'company_solo', '[{"name":"Tasha Green","phone":"(615) 555-0131","email":"tasha@example.com","home":"TN","cdlState":"TN"}]', '{}', '{}', 'applied', 0),
  (9012, null, 'owner_solo', '[{"name":"Ray Dunn","phone":"(405) 555-0144","email":"ray@example.com","home":"OK","cdlState":"OK"}]', '{"loads":["Flatbed"]}', '{}', 'applied', 0),
  (9013, 9014, 'company_team', '[{"name":"Mo Reed","phone":"(901) 555-0177","email":"mo@example.com"},{"name":"Nina Reed","phone":"(901) 555-0178","email":"nina@example.com","age":31}]', '{}', '{}', 'applied', 0)
) v(id, co, t, people, profile, extra, status, missed);

insert into app.interests (driver_id, carrier_id, offer_id, state) values
  ('DRV-9004', pg_temp.ws(1), pg_temp.offer(1), 'interested'),
  ('DRV-9004', pg_temp.ws(2), pg_temp.offer(3), 'interested'),
  ('DRV-9005', pg_temp.ws(2), pg_temp.offer(3), 'interested');
insert into app.questions (id, driver_id, carrier_id, offer_id, question, asked_at, answer) values
  ('00000000-0000-4000-b000-000000000001', 'DRV-9004', pg_temp.ws(1), pg_temp.offer(1), 'Is this driver fine with the Northeast in winter?', now() - interval '3 hours', null),
  ('00000000-0000-4000-b000-000000000002', 'DRV-9005', pg_temp.ws(2), pg_temp.offer(3), 'Any gap in the work history during the last 12 months?', now() - interval '1 day', 'No gap. The driver is still working and gives two weeks of notice.');
insert into app.applications (driver_id, carrier_id, offer_id, stage, updated_by, applied_on, contact_until, hired_on) values
  ('DRV-9011', pg_temp.ws(1), pg_temp.offer(1), 1, 'Northline Freight', current_date - 6, current_date + 8, null),
  ('DRV-9012', pg_temp.ws(4), pg_temp.offer(5), 0, 'Roadway Recruiting', current_date - 12, current_date + 2, null),
  ('DRV-9013', pg_temp.ws(3), pg_temp.offer(4), 5, 'Harbor Team Lines', current_date - 6, current_date + 8, current_date - 1);
update app.applications set filled = true where hired_on is not null;
-- One driver works there now, the other left and the profile is gone.
insert into app.placements (recruiter_id, carrier_id, carrier_name, offer_title, driver_id, driver_name, driver_type, hired_on, left_on) values
  (pg_temp.ws(0), pg_temp.ws(3), 'Harbor Team Lines', 'Amazon and dry van teams', 'DRV-9013', 'Mo Reed & Nina Reed', 'company_team', current_date - 1, null),
  (pg_temp.ws(0), pg_temp.ws(6), 'Fresh Start Transport', 'Dry van, SAP drivers welcome', 'DRV-8990', 'Carl Jensen', 'company_solo', current_date - 160, current_date - 41);
insert into app.past_submissions (driver_id, carrier_id, offer_title, applied_on, ended_on, outcome, reason) values
  ('DRV-9005', pg_temp.ws(1), 'OTR dry van and reefer', current_date - 20, current_date - 15, 'declined', 'Position filled. Would like to hear from this driver again in spring.');
insert into app.partnerships values (pg_temp.ws(0), pg_temp.ws(1), 'active'), (pg_temp.ws(0), pg_temp.ws(4), 'active'), (pg_temp.ws(0), pg_temp.ws(5), 'active');

insert into app.calls (driver_id, user_id, at, outcome, note)
select 'DRV-' || id, pg_temp.usr(1), now() - ago::interval, outcome, note
from (values
  (9010, '3 days', 'voicemail', ''),
  (9004, '2 days 4 hours', null, 'Home every second weekend is a must. Asked how new the trucks are.'),
  (9009, '2 days 1 hour', 'voicemail', 'Drives until 5 pm, better to call in the evening.'),
  (9010, '2 days', 'no_answer', ''),
  (9004, '1 day', null, 'Has an offer from another company, decides this week.'),
  (9001, '5 hours', null, 'Wants to talk it over at home first. Can start right after the holidays.')
) v(id, ago, outcome, note);
