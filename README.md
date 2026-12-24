# cdlhiring.ai admin panel

Workspace for hiring CDL truck drivers. Recruiters collect and qualify drivers, carriers describe who they need, and both follow the hiring process on one board.

## Run the demo

Needs Node 22, and no Supabase:

```bash
npm install
npm run dev
```

Sign in with **Demo account → Fill in**. The workspace menu in the sidebar switches between the recruiter and six carriers, so you can play both sides. The demo account is also an administrator. **Settings → Reset demo** puts the sample data back.

Without Supabase settings the app runs the real database code from `supabase/migrations` in a Postgres inside the browser ([PGlite](https://pglite.dev)). Data stays in that browser: other people and devices do not see it, and there are no emails. Do not enter real driver details.

**To switch to Supabase**, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` and build again. No code changes. Demo data is not carried over.

## Run with local Supabase

Needs Docker:

```bash
npx supabase start
cp .env.example .env.local
npm run dev
```

In `.env.local` set the URL to `http://127.0.0.1:54321`, the key to the publishable key that `npx supabase status` prints, and `VITE_DEMO_LOGIN=true`. Emails, such as password resets, arrive at http://127.0.0.1:54324.

| Command | Checks |
| --- | --- |
| `npm test` | Form rules, sheet import, and access, matching and hiring on the demo database |
| `npm run test:db` | The same database tests on local Supabase. **Resets its sample data.** |
| `npm run lint`, `npm run build` | Code style, types and the production build |

## Connect a hosted Supabase project

1. Create a project at https://supabase.com/dashboard.
2. Create the database. The project ref is in the project's URL.

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR-REF
   npx supabase db push
   ```

3. In **Authentication → URL Configuration**, set the site URL to your address and add `https://YOUR-ADDRESS/**` as a redirect URL.
4. In **Authentication**, keep **Confirm email** on: only a confirmed address lets a colleague into a company. Set the minimum password length to 8 and connect your own SMTP server. The built-in one only sends a few emails per hour.
5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` where you build the site, and leave `VITE_DEMO_LOGIN` off.
6. Sign up, and make yourself an administrator as described under [Administration](#administration).

`db push` does not load `supabase/seed.sql`. Keep it that way in production: it creates a login with a public password.

## Deploy to Vercel

1. In Vercel, choose **Add New → Project** and import this repository. `vercel.json` holds the build and routing settings, so keep the defaults.
2. For the demo, skip this step and the Supabase part of step 3. Otherwise, under **Environment Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from Supabase. Leave `VITE_DEMO_LOGIN` out. Never add a secret or `service_role` key: every `VITE_` value is readable in the browser.
3. Deploy, then set the Vercel address in Supabase as described in step 3 above. Otherwise email links lead to the wrong place. To use preview deployments too, add `https://*-YOUR-TEAM.vercel.app/**` as a redirect URL.

The values are built into the site, so redeploy after changing them. Vercel does not touch the database: run `npx supabase db push` first when an update adds a migration. Preview deployments use the same database as production unless you give them a second Supabase project's values.

## Administration

Administrators have an **Admin** page. To make the first one, sign up in the app (with **Join my company** if you have no company there), then run this once in the SQL editor:

```sql
update app.profiles set admin = true where id = (select id from auth.users where email = 'you@example.com');
```

- **Approve a carrier.** New carriers see nothing until you have compared their USDOT and MC numbers with FMCSA. The page links to the FMCSA record and warns when another company uses the same number. Call the phone number listed at FMCSA, not the one from the sign-up.
- **Rename a carrier.** Carriers cannot change their own name, because your check covers it.
- **Block a carrier.** It loses access at once and reads your reason. Drivers in hiring go back to their recruiters; finished placements stay. The carrier can correct its numbers, which puts it back in the queue.
- **Add a colleague.** Enter the email address. Somebody with an account is in at once. Anybody else signs up with that address and **Join my company**, and is in as soon as the address is confirmed.

The app sends no emails about any of this, so tell people yourself. Administrators see companies and people here, but no drivers.

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, React Router, TanStack Query, React Hook Form with Zod, Radix UI, Vitest. Supabase for the database, sign-in and API.

## How hiring works

1. **Lead.** The recruiter imports a sheet or adds a driver, then fills in the profile during the call. A missed call gets one follow-up on a later day; after a second miss the lead can only be deleted. Missed calls and notes stay in the driver's history.
2. **Open to work.** Needs a complete profile and the driver's agreement. Carriers with an offer at 90% fit or better see it **without name, phone or email**.
3. **Interest.** A carrier can ask for more info first. The recruiter answers in the app, and the database takes names and contact details out of the answer. When the carrier is sure, it requests contact. The recruiter checks with the driver and applies, or rejects the carrier. The first recruiter to submit a driver to a carrier keeps that driver there, for as long as they keep the profile. Others are told so. Drivers are compared by phone number. Dedicated carriers can also be applied to directly, above 70% fit.
4. **Hiring.** The carrier gets the contact details for 14 days, and the recruiter can extend that. Both sides move the driver through the stages. A carrier that declines has to give a reason. Reaching "Hired" fills one opening and creates a placement, which stays even when the driver's profile is deleted. Only the recruiter can undo a hire.
5. **Leaving.** When a hired driver leaves the job, the recruiter ends the placement. The driver becomes a new lead again and has to agree once more before anything is shared.

Carriers can also publish one lease offer (Offers, last tab). Recruiters see it in the carrier directory and next to that carrier's owner operator offers.

Matching is rule-based (`app.evaluate` in `supabase/migrations`): must-haves weigh double, and missing one hides the driver. For teams, both drivers have to qualify.

## Structure

| Folder | Contents |
| --- | --- |
| `supabase/migrations` | Tables, access rules, matching and the API functions. |
| `supabase/tests` | Tests of those rules, run through `src/api`. |
| `src/api` | Typed calls to the database functions. |
| `src/demo` | The demo database. Only downloaded when Supabase is not set up. |
| `src/domain` | Types, driver fields and wording. No React. |
| `src/pages`, `src/layout`, `src/components` | The interface. |

## Security

Tables are in the `app` schema, which the API does not expose. The browser can only call the functions in `public`, and each one checks that the signed-in user belongs to the workspace, or is an administrator. Carriers get drivers with name, phone and email blanked and contact details removed from notes, until the recruiter applies. Call notes (`app.calls`) never go to carriers, not even after applying. A new function in `public` has to start with such a check and revoke access from `anon`; `npm run test:db` fails if the second part is missing.
