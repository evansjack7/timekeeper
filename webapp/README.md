# Time Tracker (webapp)

A daily time-logging PWA: check-in prompts, a short log form (job + task
code + hours + a &le;100-char note), and weekly/biweekly reports in the
format `Grant Title / Job Code / Combined Hours / Combined Task Notes`
(entries sharing a job+task code are summed and their notes combined).

This is a separate, newer tool alongside `../fill_timecard.py` in this repo
&mdash; that script still fills Paychex Flex from a spreadsheet; this app is
where the logging happens day-to-day. The `/report` CSV export is meant to
eventually feed Paychex submission (manually for now &mdash; see "Out of
scope for v1" below).

## What's built

- **Daily logging** (`/log`): pick a job (grant), pick a task code (only
  the ones mapped to that job), enter hours, optional note (&le;100 chars,
  with a live counter). Suggestions from today's Gmail/Calendar appear as
  tappable chips if Google is configured (see below) &mdash; tap one to use
  it as the note.
- **Dashboard** (`/`): today's logged entries + total, and check-in
  controls: "Check back in 1/2/3/4h" or "That's all for today."
- **Reports** (`/report`): toggle between weekly (Sunday&ndash;Saturday)
  and biweekly (your actual pay period, anchored via env vars) views, with
  prev/next navigation and a CSV download.
- **Settings** (`/settings`): add/deactivate jobs and task codes, and check
  which task codes are valid under which job (a job/task is a many-to-many
  mapping &mdash; the same task code can apply to several jobs).
- **Push notifications**: installs as a PWA (Android: browser menu &rarr;
  "Add to Home screen" / "Install app"); once installed, enabling
  notifications (button on `/` or `/settings`) subscribes this device to
  check-in pushes, sent by a cron hitting `/api/push/trigger`.
- Seed data (`prisma/seed.ts`) uses the **real** job/task codes already in
  use in `../fill_timecard.py`'s `JOB_COSTING_MAP` / `LABOR_DIST_MAP`, plus
  task `34` ("Coordinating Learning Network") which wasn't in that script
  yet. Edit freely in `/settings` as your real codes change.

## Out of scope for v1 (by design, revisit later)

- **No SMS/Twilio.** Push notifications (PWA) are the notification channel.
- **No live Paychex API integration.** `/report` produces a clean
  weekly/biweekly rollup + CSV; getting that into Paychex is still a manual
  step. (The actively-used sibling app, `../docs/` + `../apps-script/`, has
  since grown a per-day CSV export and `fill_timecard.py` was updated to
  read it directly &mdash; this Next.js app's own `/report` CSV still only
  does the aggregated rollup described above, since this tool isn't the one
  in day-to-day use.)

## One-time setup

### 1. Install dependencies

```
npm install
```

### 2. Database (Postgres)

Any Postgres works. For a free hosted one: [Neon](https://neon.tech) or
[Supabase](https://supabase.com) &mdash; create a project, copy the
connection string.

Create `.env` (used by the Prisma CLI) with:

```
DATABASE_URL="postgresql://user:password@host:5432/dbname?sslmode=require"
```

Then:

```
npm run db:migrate   # creates tables (prompts for a migration name on first run)
npm run db:seed       # loads the real job/task codes
```

(`npm run db:deploy` is the non-interactive equivalent for production/CI.)

### 3. Push notification keys (VAPID)

```
npm run vapid:generate
```

Copy the two printed lines into `.env.local` (local dev) or your host's
env vars (production):

```
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_CONTACT_EMAIL=mailto:you@example.com
```

### 4. Google OAuth (optional &mdash; for Gmail/Calendar suggestions)

This app needs its **own** Google OAuth credentials (separate from any
Claude/Gmail connector) since it runs unattended:

1. [Google Cloud Console](https://console.cloud.google.com) &rarr; new
   project &rarr; enable the **Gmail API** and **Google Calendar API**.
2. **OAuth consent screen**: External (or Internal if using Workspace),
   add yourself as a test user. Scopes needed:
   `gmail.readonly`, `calendar.readonly`.
3. **Credentials** &rarr; Create OAuth client ID &rarr; type "Web
   application" &rarr; add `http://localhost:3000/oauth/callback` (and your
   production URL + `/oauth/callback`) as an authorized redirect URI.
4. Use Google's [OAuth Playground](https://developers.google.com/oauthplayground)
   (gear icon &rarr; "Use your own OAuth credentials", paste your client
   ID/secret) to do the consent flow once with the two scopes above, and
   exchange for a **refresh token**.
5. Set env vars:

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REFRESH_TOKEN=...
```

Without these three set, `/log` simply shows no suggestion chips &mdash;
everything else works fine.

### 5. Pay period anchor + workday hours (optional, has sane defaults)

```
PAY_PERIOD_ANCHOR_YEAR=2026    # a year/month/day that was the FIRST DAY
PAY_PERIOD_ANCHOR_MONTH=1      # of a real biweekly pay period (a Sunday) —
PAY_PERIOD_ANCHOR_DAY=4        # check an old Paychex timecard for this
WORKDAY_START_HOUR=8           # check-in prompts won't fire before this
WORKDAY_END_HOUR=18            # or clamp to next day's start after this
DEFAULT_CHECKIN_INTERVAL_HOURS=3
TZ=America/New_York             # IMPORTANT: set this, or workday hours are
                                 # interpreted in the server's own timezone
```

### 6. Run it

```
npm run dev
```

## Deploying (Vercel)

1. Push this repo to GitHub, import it in Vercel (Root Directory
   `webapp`), set all the env vars above (`DATABASE_URL`, VAPID keys,
   Google OAuth vars, `TZ`, pay period anchor) in the Vercel project
   settings.
2. Set `CRON_SECRET` to a random string in Vercel env vars &mdash;
   `/api/push/trigger` checks for it as `Authorization: Bearer <value>`.
3. After the first deploy, run `npm run db:deploy` once (locally, pointed
   at the production `DATABASE_URL`) to apply migrations, then
   `npm run db:seed`.
4. Open the deployed URL on your Android phone, install it (Add to Home
   screen), open it from the home screen icon, and tap "Enable" on push
   notifications.

### Scheduling the check-in prompts (GitHub Actions, not Vercel Cron)

Vercel's **Hobby** plan only allows cron jobs to run once a day, which
doesn't fit "check in several times a day." Rather than needing a paid
Vercel plan, the schedule lives in this repo's own GitHub Actions workflow
instead (`.github/workflows/time-tracker-checkin.yml` &mdash; note: at the
repo root, not inside `webapp/`, since GitHub only picks up workflows from
`.github/workflows` at the top level). It just calls `/api/push/trigger`
on a cron schedule &mdash; GitHub Actions has no run-frequency limit on
free accounts.

To enable it, in the GitHub repo &rarr; Settings &rarr; Secrets and
variables &rarr; Actions, add two **repository secrets**:

- `APP_URL` &mdash; your deployed Vercel URL, no trailing slash (e.g.
  `https://time-webapp.vercel.app`)
- `CRON_SECRET` &mdash; the same value you set in Vercel's env vars above

The workflow defaults to hourly, 13:00&ndash;22:00 UTC, weekdays &mdash;
edit the `cron:` line in the workflow file to match your actual workday
(the schedule is always UTC, regardless of `TZ`). You can also trigger it
manually from the repo's Actions tab (`workflow_dispatch`) to test before
waiting for the next scheduled run.

## Data model notes

- A `Job` is a grant/funding source (e.g. `132 CCRPC General`) &mdash;
  matches Paychex "Job Costing."
- A `TaskCode` is shared across jobs (e.g. `02 Technical Assistance`) &mdash;
  matches Paychex "Labor Distribution." The `JobTaskCode` table is the
  "which task codes does this job allow" mapping, editable in `/settings`.
- `TimeEntry` rows are never merged at write time &mdash; every log action
  creates a new row (so history/audit trail stays intact). Summing and
  note-combining only happens when a report is generated
  (`src/lib/report.ts`), which is also where the 100-character combined
  note limit is enforced (truncated with an ellipsis if needed).
