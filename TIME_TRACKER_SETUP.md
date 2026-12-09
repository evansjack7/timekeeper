# Time Tracker — setup (Google Sheet + Apps Script + GitHub Pages)

This replaces the earlier Next.js/Vercel/Neon/Postgres version. Same
features (job/task-code logging, weekly + biweekly reports, check-in
reminders), but everything now runs on two accounts you already have —
Google and GitHub — with no separate hosting/database signups.

- **Data**: a Google Sheet.
- **API**: a Google Apps Script Web App bound to that sheet (`apps-script/Code.gs`).
- **Frontend**: a static PWA (`docs/`) hosted on GitHub Pages.
- **Check-in reminders**: a Google Chat message, sent on a schedule by an
  Apps Script time-driven trigger — no device push subscriptions to manage.

## 1. Create the Google Sheet

1. Create a new blank Google Sheet. Name it whatever you like (e.g. "Time Tracker Data").
2. Create three tabs, named exactly: `Jobs`, `TaskCodes`, `Entries`. (`TaskCodes`
   is a job×task matrix, not a plain list — see `apps-script/seed-data.md`
   for its exact shape before you paste anything in.)
3. Paste the seed data from `apps-script/seed-data.md` into each tab (select
   cell A1 on each tab, then paste — Sheets will spread it into columns/rows
   automatically). This gives you the real job/task codes already in use
   (from `fill_timecard.py`'s own cost/labor maps) and an empty `Entries`
   tab with just the header row.
4. **File > Settings > General > Time zone** — set this to your actual time
   zone (e.g. `America/New_York`). This drives what "today" and "workday
   hours" mean for check-ins.

## 2. Add the Apps Script backend

1. In the Sheet: **Extensions > Apps Script**.
2. Delete the default empty `Code.gs` contents, paste in the full contents
   of `apps-script/Code.gs` from this repo.
3. Click **Deploy > New deployment**.
   - Type: **Web app**.
   - Execute as: **Me**.
   - Who has access: **Anyone**.
   - Deploy, and authorize the permissions it asks for (it needs access to
     this one Sheet).
4. Copy the **Web app URL** it gives you (ends in `/exec`) — you'll need it
   in step 4 below.

### Script properties (Project Settings (gear icon) > Script Properties)

Add these:

| Property | Value |
|---|---|
| `CHAT_WEBHOOK_URL` | Your Google Chat incoming webhook URL (the one you already generated) |
| `APP_URL` | Your GitHub Pages URL once you know it (step 5) — optional, just gets included as a link in the chat ping |

Everything else (`WORKDAY_START_HOUR`, `WORKDAY_END_HOUR`,
`DEFAULT_CHECKIN_INTERVAL_HOURS`, `PAY_PERIOD_ANCHOR_YEAR/MONTH/DAY`) has
sensible defaults baked into the code (8am–6pm workday, check in every 3h,
pay period anchored to Sun Jan 4, 2026) — only add them as script properties
if you want to override a default.

### Set up the check-in schedule

**Triggers** (clock icon, left sidebar) **> Add Trigger**:
- Function: `sendCheckInIfDue`
- Event source: **Time-driven**
- Type: **Hour timer**
- Every hour

That's it — the function itself checks weekday + working-hours before ever
pinging Chat, so one "every hour, forever" trigger is all you need.

## 3. Fill in the frontend's API URL

In `docs/api.js`, replace:

```js
const APPS_SCRIPT_URL = "PASTE_YOUR_APPS_SCRIPT_WEB_APP_URL_HERE";
```

with the Web app URL from step 2.3, then commit and push.

## 4. Enable GitHub Pages

In the `evansjack7/time` repo on GitHub: **Settings > Pages**.
- Source: **Deploy from a branch**.
- Branch: the repo's default branch (currently `claude/paychex-timecard-filler-acad8w`), folder **`/docs`**.
- Save. GitHub will give you a URL like `https://evansjack7.github.io/time/` —
  that's your app.

(Optional: once you have that URL, go back and add it as the `APP_URL`
script property in Apps Script, so check-in Chat messages include a direct
link to the log page.)

## 5. Try it

- Open the GitHub Pages URL. You should see "Today" with 0h logged.
- On Android Chrome: menu (⋮) > "Install app" / "Add to Home screen" — same
  as before, this should now work cleanly (the service worker here has a
  fetch handler from the start).
- Log a time entry, confirm it shows up on **Report** for this week.
- To test the Chat ping without waiting for the hourly trigger: in the Apps
  Script editor, select the `sendCheckInIfDue` function from the dropdown
  and click **Run** once (temporarily clear the `nextPromptAt`/`doneForDate`
  script properties first if it doesn't fire, since those gate whether a
  check-in is "due").

## What's intentionally different from the old version

- **No push notifications / no VAPID keys** — reminders are a Google Chat
  message instead. Simpler, same effect (a ping on your phone).
- **No database, no migrations** — the Sheet *is* the database. Add a column
  by adding a column; no schema file to keep in sync.
- **No separate hosting** — GitHub Pages serves static files from this same
  repo; Apps Script is "serverless" by nature (no server to manage, scale,
  or pay for).
- **Editing jobs/task codes** happens either in Settings (writes to the
  Sheet via the API) or by just editing the Sheet directly — both work,
  since the Sheet is the single source of truth.

## Old Vercel/Neon/Next.js version

`webapp/` still has the old Next.js implementation. It's unused once the
above is working — ask me to tear down the Vercel project and Neon
database when you're ready, and/or delete `webapp/` from the repo.
