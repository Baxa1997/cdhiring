# cdlhiring.ai admin panel

Workspace for hiring CDL truck drivers. Recruiters collect and qualify drivers, carriers describe who they need, and both follow the hiring process on one board.

## Run

```bash
npm install
npm run dev
```

Sign in with **Demo account → Fill in** on the login page (`demo@example.com` / `demo1234`). The workspace menu in the sidebar switches between the recruiter and six carriers, so you can play both sides.

`npm test`, `npm run lint` and `npm run build` check the project.

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, React Router, TanStack Query, React Hook Form with Zod, Radix UI, Vitest.

## How hiring works

1. **Lead.** The recruiter imports a sheet or adds a driver, then fills in the profile during the call. A missed call gets one follow-up on a later day; after a second miss the lead can only be deleted.
2. **Open to work.** Needs a complete profile and the driver's agreement. Carriers with an offer at 90% fit or better see it **without name, phone or email**.
3. **Interest.** A carrier requests contact. The recruiter checks with the driver and applies, or rejects the carrier. Dedicated carriers can also be applied to directly, above 70% fit.
4. **Hiring.** The carrier gets the contact details for 14 days. Both sides move the driver through the stages. Reaching "Hired" fills one opening.

Matching is rule-based (`src/domain/matching.ts`): must-haves weigh double, and missing one hides the driver. For teams, both drivers have to qualify.

## Structure

| Folder | Contents |
| --- | --- |
| `src/domain` | Types, driver fields, matching rules. No React. |
| `src/api` | Every read and write the pages use, including access rules. |
| `src/mocks` | Stand-in database in `localStorage`, with sample data. |
| `src/pages`, `src/layout`, `src/components` | The interface. |

## Before production

There is no server yet. `src/api` runs in the browser against `src/mocks`, so accounts, passwords and access rules are **not secure**. To connect a backend, replace the function bodies in `src/api` with HTTP calls and keep their signatures. The server has to enforce the same rules, above all that contact details never leave it before the driver agrees. Carrier verification (USDOT, MC) is a demo button for now.
