# Paychex timecard filler

Fills in your Paychex Flex timecard from your tracking spreadsheet, without
ever seeing your Paychex password. It attaches to a Chrome tab *you've*
already logged into, fills in the draft, checks the total hours against
your spreadsheet, and stops — you review it and click Submit yourself.

## One-time setup

### 1. Install dependencies

```
pip install -r requirements.txt
```

No `playwright install` needed — this script attaches to your real,
already-running Chrome instead of launching Playwright's bundled browser.

### 2. Launch Chrome with remote debugging on

This has to be a *fresh* Chrome launch (the debugging flag doesn't attach to
an already-open Chrome). Use a separate profile so it doesn't touch your
everyday browsing session:

**Mac:**
```
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/paychex-chrome-profile"
```

**Windows (PowerShell):**
```
& "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  --remote-debugging-port=9222 `
  --user-data-dir="$env:USERPROFILE\paychex-chrome-profile"
```

**Linux:**
```
google-chrome --remote-debugging-port=9222 --user-data-dir="$HOME/paychex-chrome-profile"
```

A new, separate Chrome window opens. Log into Paychex Flex in it like
normal. This profile remembers your login, so most weeks you'll skip
straight to logging in (or you may already be logged in) — you only go
through Paychex's full login flow again if the session's expired.

Consider making this a saved shortcut/alias since you'll run it every week.

> **Important — `--user-data-dir` must point somewhere other than Chrome's
> default location.** Recent Chrome versions (roughly v136+) refuse to open
> the remote-debugging port at all when launched against the *default*
> user-data-dir — this includes launching an existing named profile (e.g.
> `--profile-directory="Profile 5"`) without also passing a custom
> `--user-data-dir`. Chrome opens the window completely normally and gives
> no error; port 9222 just never starts listening. Killing every `chrome.exe`
> process first does **not** fix this — it's a hard security restriction,
> not a stuck-process issue. If you want to reuse an existing profile's
> saved Paychex login instead of logging in fresh in the new profile, copy
> that profile's folder into your custom `--user-data-dir` first, then point
> both flags at it, e.g. on Windows:
> ```powershell
> Copy-Item "C:\Users\<you>\AppData\Local\Google\Chrome\User Data\Profile 5" `
>   -Destination "$env:USERPROFILE\paychex-chrome-profile\Profile 5" -Recurse
>
> & "C:\Program Files\Google\Chrome\Application\chrome.exe" `
>   --remote-debugging-port=9222 `
>   --user-data-dir="$env:USERPROFILE\paychex-chrome-profile" `
>   --profile-directory="Profile 5"
> ```
> (Fully quit Chrome before copying, so its files aren't locked. Find a
> profile's real folder name — display names like "DEBUG" aren't it — via
> `chrome://version` → **Profile Path** while that profile is active.)
>
> Verify the port actually came up before running the script: `netstat -ano
> | findstr :9222` (Windows) should show a `LISTENING` line, and
> `http://localhost:9222/json` (must be `http://`, not `https://`) should
> return JSON listing open tabs.

### 3. Navigate to the right screen

In that Chrome window: **Time & Attendance → Overview → Period** view,
showing **Edit Time Card** for the pay period you want to fill (the same
screen we've been working in together). Leave that tab open — that's what
the script attaches to.

## Weekly workflow

1. **Export your timecard CSV.** In Timekeeper's Report page, switch to
   "Pay period (14 days)" and click **Export for Paychex (pay period)** —
   save it somewhere findable, e.g. `~/Downloads/paychex-export.csv`. (No
   more downloading the Google Sheet as .xlsx — Timekeeper's own export
   already has the per-day breakdown this script needs.)
2. **Launch the debug Chrome** (step 2 above), log in, navigate to the
   Period view (step 3 above).
3. **Dry run first, always:**
   ```
   python fill_timecard.py --csv ~/Downloads/paychex-export.csv --week 1 --dry-run
   ```
   This prints exactly what it *would* enter for every row — Type, Hours,
   Job Costing, Labor Distribution, Note — without touching the browser.
   Read it. If a row says `NO MAPPING`, see "Adding new codes" below before
   going further.
4. **Run for real:**
   ```
   python fill_timecard.py --csv ~/Downloads/paychex-export.csv --week 1
   ```
   Watch the browser while it runs, especially the first few times — it's
   your real timecard. It fills every entry, then prints a cross-check of
   the spreadsheet's total hours against Paychex's own TOTAL HOURS number.
5. **Review in the browser and click Submit yourself.** The script never
   does this for you.
6. Repeat with `--week 2` (or `--week both` once you trust it).

## Adding new job/task codes

Job Costing and Labor Distribution vary independently, so they're two
separate lookup tables in `fill_timecard.py`, not one keyed by the (job,
task) pair:

- **`JOB_COSTING_MAP`** — one entry per job category (e.g. `"132 CCRPC
  General"`). A given job always uses the same Job Costing option no
  matter which task the hours were logged against.
- **`LABOR_DIST_MAP`** — one entry per task code (e.g. `"02 Technical
  Assistance"`). A given task always uses the same Labor Distribution
  option no matter which job it was billed under — so once you've mapped
  task `02` to `ADV-02 ...`, *every* job that uses task `02` resolves
  automatically, with nothing new to add.

This means a brand-new job only needs one new line in `JOB_COSTING_MAP`,
and a brand-new task only needs one new line in `LABOR_DIST_MAP` — you
don't need to re-map a task for every job it's used under.

When the dry run reports `NO MAPPING for ...`, it tells you exactly which
map(s) are missing an entry:

1. Run the one-time dump to see every option Paychex actually offers:
   ```
   python fill_timecard.py --dump-lists
   ```
   This opens the Job Costing and Labor Distribution pickers on whatever
   row is first in the current view and prints every option. (It cancels
   out without saving anything — safe to run any time.)
2. If `JOB_COSTING_MAP` is missing an entry, find the Job Costing option
   whose 3-digit code matches your spreadsheet's job category (this part's
   reliable — the 3 digits are the key, same rule we used by hand) and add
   it:
   ```python
   JOB_COSTING_MAP = {
       ...
       "172 Statewide TA": "LM-172L-Complete Streets TA outside of Chittenden County-172L",
   }
   ```
3. If `LABOR_DIST_MAP` is missing an entry, find the matching Labor
   Distribution option. This one's *not* keyed by a clean rule — match by
   the description text, the way we did it manually (e.g. "23 Pedestrian
   safety education" in the spreadsheet matched "BS 23 Pedestrian safety
   education" in Paychex almost verbatim). If nothing obviously matches,
   don't guess — ask whoever set up your org's Paychex codes. Add it:
   ```python
   LABOR_DIST_MAP = {
       ...
       "38 Ebike Promotion": "<the Labor Distribution option text you found>",
   }
   ```
4. Re-run the dry run to confirm the row now resolves.

One job and one task are already known to be missing as of this writing —
`"172 Statewide TA"` (needs a `JOB_COSTING_MAP` entry) and `"38 Ebike
Promotion"` (needs a `LABOR_DIST_MAP` entry) — needed for Week 2's
Tuesday/Thursday entries. Task `"02 Technical Assistance"` is already
mapped, so once `"172 Statewide TA"` has a Job Costing entry, that
combination resolves on its own.

## Safety design, and its limits

- **Credentials:** the script never sees your Paychex username or password.
  It only attaches to a Chrome tab you logged into yourself. If Chrome
  ever prompts for a password while the script is running, something's
  wrong — stop and check what's happening.
- **Never auto-submits.** Every run stops at a filled-in draft.
- **Pre-flight check:** before touching the browser at all, it verifies
  every day's itemized spreadsheet rows sum to that day's stated total.
  Catches spreadsheet mistakes early.
- **Post-fill cross-check:** after filling, it compares Paychex's own
  displayed TOTAL HOURS to the spreadsheet's period total. This is the
  check that would have caught the skipped Monday PTO entry — if a day
  gets silently missed, the totals won't match and it tells you so instead
  of you finding out on payday.
- **Hard-stops on unmapped codes** rather than guessing — see above.
- **What it can't protect against:** if a row-level selector inside
  `fill_day()` silently matches the *wrong* field (e.g., Hours and Note
  land swapped, or it edits a different day's row than intended), the
  cross-check might still show matching totals while the details are
  wrong. That's exactly why step 4 above says to watch the browser,
  especially early on — the total-hours check is a strong safety net, not
  a substitute for reading what actually got typed in.

## If something breaks (Paychex changed their UI)

The row-level selectors in `fill_day()` (and the helpers around it —
`day_container`, `set_pay_type`, `get_date_group_rows`) were built from
directly watching the live Paychex UI on 2026-08-25, using accessibility
roles (Playwright's `get_by_role`) rather than CSS classes, which tend to
be more stable — but any third-party app can change its markup without
notice. If a run throws a Playwright timeout/locator error:

1. Install the Playwright inspector: `playwright codegen
   https://myapps.paychex.com` (log in, navigate to the same screen).
2. Interact with the page the way the failing step does (click Add Entry,
   click the Type option, etc.) — codegen prints the actual selector it
   used.
3. Swap that selector into the relevant spot in `fill_timecard.py`.

The overall flow (fill Hours/Note directly in the row → click that row's
Org button → pick Job Costing → pick Labor Distribution → Save) should
hold even if individual selectors need touch-ups.
