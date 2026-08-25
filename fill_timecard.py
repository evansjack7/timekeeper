#!/usr/bin/env python3
"""
fill_timecard.py — fills your Paychex Flex timecard from your tracking spreadsheet.

WHAT THIS DOES
    Reads your Google Sheet (downloaded locally as .xlsx), matches each day's
    itemized hours to the current Paychex Flex "Edit Time Card" period by
    POSITION (1st day of period <-> 1st day-block in the sheet, etc — NOT by
    calendar date, since they don't always line up), and fills in Type, Hours,
    Job Costing, Labor Distribution, and Note for every entry.

    It NEVER clicks Submit. It always stops at a filled-in draft for you to
    review in the browser and submit yourself.

WHAT THIS DOES NOT DO
    It does not know your Paychex username or password. You log in yourself,
    in your own real Chrome browser, before running this script (see README.md).
    The script only attaches to that already-logged-in browser tab.

SAFETY CHECKS
    1. Pre-flight: for every day, the itemized entries in the spreadsheet must
       sum to that day's stated total. If they don't, the script stops before
       touching Paychex at all — it's telling you the spreadsheet itself has
       a problem.
    2. Post-fill: after filling every entry, it reads Paychex's own "TOTAL
       HOURS" number off the page and compares it to the spreadsheet's period
       total. If they don't match, it prints exactly what it entered so you
       can see what's missing — this is the check that would have caught the
       skipped Monday PTO entry.

USAGE
    python fill_timecard.py --sheet ~/Downloads/sheet.xlsx --week 1
    python fill_timecard.py --sheet ~/Downloads/sheet.xlsx --week 2
    python fill_timecard.py --sheet ~/Downloads/sheet.xlsx --week both
    python fill_timecard.py --dump-lists     # one-time: print every Job Costing
                                              # and Labor Distribution option
                                              # Paychex has, to help you fill in
                                              # JOB_COSTING_MAP / LABOR_DIST_MAP below.
    python fill_timecard.py --sheet ... --week 1 --dry-run   # plan only, no clicks

REQUIREMENTS
    pip install playwright openpyxl
    (No `playwright install` needed — we attach to your real Chrome, we don't
    launch Playwright's bundled browser.)

See README.md for one-time setup (launching Chrome with remote debugging on).
"""

import argparse
import re
import sys
from dataclasses import dataclass, field
from typing import Optional

import openpyxl
from playwright.sync_api import sync_playwright, Page, TimeoutError as PWTimeout

CDP_URL = "http://localhost:9222"

# ---------------------------------------------------------------------------
# JOB_COSTING_MAP / LABOR_DIST_MAP — two independent lookup tables.
#
# Job Costing and Labor Distribution turn out to vary independently: a given
# job (job_category) always uses the same Job Costing option no matter which
# task you logged time against, and a given task (task_code) always uses the
# same Labor Distribution option no matter which job it was done under (e.g.
# task "02 Technical Assistance" is always Labor Distribution "ADV-02 ...",
# whether it's billed to job "132 CCRPC General" or job "172 Statewide TA").
# So each side is keyed on its own, not on the (job, task) pair — one entry
# per job, one entry per task, instead of one entry per combination.
#
# JOB_COSTING_MAP
#   Key:   job_category_text exactly as it appears in the "Tasks" tab of your
#          spreadsheet, e.g. "132 CCRPC General"
#   Value: the Job Costing option text exactly as it appears as an OPTION in
#          Paychex's Job Costing picker (run --dump-lists for the full list)
#
# LABOR_DIST_MAP
#   Key:   task_code_text exactly as it appears in the "Tasks" tab of your
#          spreadsheet, e.g. "02 Technical Assistance"
#   Value: the Labor Distribution option text exactly as it appears as an
#          OPTION in Paychex's Labor Distribution picker
#
# Entries below marked CONFIRMED were verified live against the actual Paychex
# dropdown. Entries marked "HIGH CONFIDENCE, VERIFY ONCE" were matched by
# shared text/number but never actually saved and eyeballed in the UI — check
# the first time they're used. Anything NOT in both tables makes the script
# stop and tell you exactly what's missing, rather than guess.
# ---------------------------------------------------------------------------
JOB_COSTING_MAP = {
    # CONFIRMED — saved live and visually verified in Paychex on 2026-08-25
    "132 CCRPC General": "CCRPC - UPWP-132Q-Complete Streets TA-132Q",
    "100 Admin": "LM-100L-Admin & Finance-100",

    # HIGH CONFIDENCE, VERIFY ONCE
    "168 BSU WalkSmart": "BSU- 168P-WalkSmart-168P",
    "228 Advocacy": "LM-228L-Advocacy-228",

    # NOT YET MAPPED — needed for Week 2 (Aug 26-Sep 1) but no confirmed match
    # found. Run --dump-lists, search the Job Costing list for "Statewide" /
    # "172", fill this in, then re-run.
    # "172 Statewide TA": None,
}

LABOR_DIST_MAP = {
    # CONFIRMED — saved live and visually verified in Paychex on 2026-08-25
    "02 Technical Assistance": "ADV-02 Complete Streets Tech Assistance",
    "08 Staff Meetings": "ADF-08 Staff meetings and check-ins",
    "13 General": "ADF-13 General Admin",

    # HIGH CONFIDENCE, VERIFY ONCE — matched by exact/near-exact text overlap
    # with a Labor Distribution option, but not yet saved-and-eyeballed live.
    "23 Pedestrian safety education": "BS 23 Pedestrian safety education",   # verbatim match — high confidence
    "27 NB Local Advocacy": "ADV-27 Local-level advocacy or lobbying",       # matched by the "27" — check once

    # NOT YET MAPPED — needed for Week 2 (Aug 26-Sep 1) but no confirmed match
    # found. Run --dump-lists, search the Labor Distribution list for "Ebike",
    # fill this in, then re-run.
    # "38 Ebike Promotion": None,
}

# Paychex's exact Job Costing text for plain PTO rows (Type=PTO days use
# Org "Unassigned" and no Labor Distribution — matches how we entered Week 1)
PTO_ORG_TEXT = "Unassigned"

DAY_ORDER = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

# Column letters for each day-block in the "Input" tab: (JobCategory, TaskCode, ComboLabel, Note, Hours)
DAY_COLUMNS = {
    "Sunday":    ("C", "D", "E", "F", "G"),
    "Monday":    ("H", "I", "J", "K", "L"),
    "Tuesday":   ("M", "N", "O", "P", "Q"),
    "Wednesday": ("R", "S", "T", "U", "V"),
    "Thursday":  ("W", "X", "Y", "Z", "AA"),
    "Friday":    ("AB", "AC", "AD", "AE", "AF"),
    "Saturday":  ("AG", "AH", "AI", "AJ", "AK"),
}


@dataclass
class Entry:
    job_category: Optional[str]
    task_code: Optional[str]
    note: Optional[str]
    hours: float


@dataclass
class DayBlock:
    week: int          # 1 or 2
    day_name: str       # "Sunday".."Saturday"
    header_total: float
    entries: list = field(default_factory=list)

    @property
    def is_unlabeled_total_only(self):
        """True for days where the sheet has a raw hour total but no itemized
        job/task/note rows — per your standing rule, these get entered as a
        single PTO row."""
        return self.header_total > 0 and len(self.entries) == 0


# ---------------------------------------------------------------------------
# Spreadsheet parsing
# ---------------------------------------------------------------------------

def find_week_header_rows(ws) -> dict:
    """Locate the header row for each week's block by scanning the Sunday
    column (C) for rows where col F == 'Sunday'. Returns {1: row, 2: row}."""
    header_rows = []
    for row in range(1, ws.max_row + 1):
        if ws[f"F{row}"].value == "Sunday":
            header_rows.append(row)
    if len(header_rows) < 2:
        raise RuntimeError(
            f"Expected to find 2 week headers (Sunday label in column F) in the "
            f"Input tab, found {len(header_rows)} at rows {header_rows}. The "
            f"sheet layout may have changed — check DAY_COLUMNS / this function."
        )
    return {1: header_rows[0], 2: header_rows[1]}


def parse_week(ws, week_num: int, header_row: int, next_header_row: Optional[int]) -> list:
    """Parse one week's 7 day-blocks starting at header_row."""
    max_scan_row = (next_header_row - 1) if next_header_row else (header_row + 20)
    blocks = []
    for day_name in DAY_ORDER:
        c1, c2, c3, c4, c5 = DAY_COLUMNS[day_name]
        header_total = ws[f"{c5}{header_row}"].value or 0
        block = DayBlock(week=week_num, day_name=day_name, header_total=float(header_total))
        for row in range(header_row + 1, max_scan_row + 1):
            job = ws[f"{c1}{row}"].value
            task = ws[f"{c2}{row}"].value
            note = ws[f"{c4}{row}"].value
            hours = ws[f"{c5}{row}"].value
            if hours is None:
                continue
            if job is None and task is None and note is None:
                # A row with only a raw hour total and no job/task/note is not
                # a real itemized entry — it's the "no code, no note" case your
                # standing rule covers (assume PTO for the day via header_total,
                # see DayBlock.is_unlabeled_total_only). Skip it here so it
                # doesn't get counted as a coded Work entry.
                continue
            block.entries.append(Entry(job_category=job, task_code=task, note=note, hours=float(hours)))
        blocks.append(block)
    return blocks


def parse_spreadsheet(xlsx_path: str) -> dict:
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    ws = wb["Input"]
    headers = find_week_header_rows(ws)
    week1 = parse_week(ws, 1, headers[1], headers[2])
    week2 = parse_week(ws, 2, headers[2], None)
    return {1: week1, 2: week2}


def preflight_check(weeks: dict) -> bool:
    """Verify each day's itemized entries sum to its stated header total.
    Returns True if everything checks out; prints details either way."""
    ok = True
    print("\n=== PRE-FLIGHT: itemized entries vs. spreadsheet day totals ===")
    for week_num, blocks in weeks.items():
        for b in blocks:
            item_sum = round(sum(e.hours for e in b.entries), 2)
            stated = round(b.header_total, 2)
            if b.entries and abs(item_sum - stated) > 0.01:
                ok = False
                print(f"  MISMATCH  Week {week_num} {b.day_name}: items sum to "
                      f"{item_sum}h but header says {stated}h")
            elif b.is_unlabeled_total_only:
                print(f"  (assume-PTO) Week {week_num} {b.day_name}: {stated}h, "
                      f"no items in sheet -> will enter as a single PTO row")
            else:
                print(f"  ok        Week {week_num} {b.day_name}: {stated}h "
                      f"({len(b.entries)} item(s))")
    print(f"=== PRE-FLIGHT {'PASSED' if ok else 'FAILED'} ===\n")
    return ok


def period_total(weeks: dict, which: str) -> float:
    total = 0.0
    for week_num, blocks in weeks.items():
        if which != "both" and week_num != int(which):
            continue
        for b in blocks:
            total += b.header_total
    return round(total, 2)


# ---------------------------------------------------------------------------
# Browser attach + page interaction
# ---------------------------------------------------------------------------

def attach_to_paychex_page(playwright) -> Page:
    print(f"Attaching to Chrome at {CDP_URL} ...")
    browser = playwright.chromium.connect_over_cdp(CDP_URL)
    for ctx in browser.contexts:
        for page in ctx.pages:
            if "paychex.com" in page.url and "Time" in page.title():
                print(f"  found tab: {page.title()} ({page.url[:80]}...)")
                return page
    raise RuntimeError(
        "Couldn't find a Paychex Time & Attendance tab in your running Chrome. "
        "Make sure Chrome is launched with --remote-debugging-port=9222, you're "
        "logged into Paychex Flex, and you're on the Time & Attendance > Edit "
        "Time Card > Period view for the pay period you want to fill. "
        "See README.md."
    )


def dump_option_lists(page: Page):
    """Open the Job Costing and Labor Distribution pickers on the first
    editable row and print every option, to help fill in JOB_COSTING_MAP /
    LABOR_DIST_MAP."""
    print("\nOpening first row's Org / Edit Details panel to enumerate pickers...")
    org_links = page.get_by_role("button").filter(has_text=re.compile(r"Unassigned|-\d{2,3}"))
    org_links.first.click()
    page.wait_for_timeout(800)

    for field_name, label in [("Job Costing", "job_costing"), ("Labor Distribution", "labor_distribution")]:
        print(f"\n=== {field_name} — full option list ===")
        try:
            page.get_by_text(field_name, exact=False).first.click()
            page.wait_for_timeout(500)
            options = page.get_by_role("option").all_text_contents()
            for opt in options:
                print(f"  {opt}")
            # close this picker
            cancel = page.get_by_role("button", name="Cancel")
            if cancel.count():
                cancel.first.click()
                page.wait_for_timeout(300)
        except PWTimeout:
            print(f"  (couldn't open {field_name} picker — check selectors by hand)")

    print("\nDone. Cancel out of the Edit Details panel in the browser (nothing was saved).")


DATE_HEADING_RE = r"^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), [A-Z][a-z]{2} \d{1,2}$"


def get_date_group_rows(page: Page):
    """Return the 14 date-group containers on the Period view, in DOM order
    (which is chronological Sun..Sat, Sun..Sat — matched by POSITION to the
    spreadsheet's day blocks, not by literal date)."""
    headings = page.locator(f"text=/{DATE_HEADING_RE}/")
    count = headings.count()
    if count != 14:
        print(f"  WARNING: expected 14 date headers on the Period view, found {count}. "
              f"The regex in DATE_HEADING_RE, or the container-lookup XPath in "
              f"day_container(), may need adjusting for the current Paychex layout — "
              f"inspect with `playwright codegen` against a logged-in tab if this breaks.")
    return headings


def day_container(heading_locator):
    """Given one date heading, return its enclosing day-block container —
    the nearest ancestor that also contains that day's 'Add Entry' link.
    This is how we scope all row-level lookups (Type/Hours/Org/Note) to just
    THIS day, without needing exact row/column CSS classes."""
    return heading_locator.locator("xpath=ancestor::*[.//text()='Add Entry']").first


def set_pay_type(container, type_name: str):
    """Click the Type option for the most-recently-added row in this
    container. Paychex keeps all 7 Type options (Work/PTO/Bereavement/
    Holiday/Sick/Unpaid/Vacation) present in the DOM per row at all times —
    clicking the option directly selects it, no need to first 'open' the
    listbox visually (confirmed working this way interactively 2026-08-25)."""
    listbox = container.get_by_role("listbox", name=re.compile("Pay Type Selector")).last
    option = listbox.get_by_role("option", name=type_name, exact=True)
    try:
        option.click(timeout=3000)
    except PWTimeout:
        option.click(force=True)  # option may be flagged not-visible until "open"


def resolve_codes(job_category: str, task_code: str, week: int, day_name: str, note: Optional[str]):
    """Look up this entry's Job Costing (by job_category) and Labor
    Distribution (by task_code) independently — see the JOB_COSTING_MAP /
    LABOR_DIST_MAP comment for why these are two separate tables rather than
    one keyed by the (job, task) pair. Raises with exactly what's missing
    rather than guessing."""
    job_costing_text = JOB_COSTING_MAP.get(job_category)
    labor_dist_text = LABOR_DIST_MAP.get(task_code)
    missing = []
    if job_costing_text is None:
        missing.append(f"JOB_COSTING_MAP[{job_category!r}]")
    if labor_dist_text is None:
        missing.append(f"LABOR_DIST_MAP[{task_code!r}]")
    if missing:
        raise RuntimeError(
            f"Missing {' and '.join(missing)} (Week {week} {day_name}, "
            f"job='{job_category}', task='{task_code}', note: '{note}'). Run "
            f"--dump-lists, find the right option(s), add them to the map(s), "
            f"and re-run. Nothing past this point was submitted."
        )
    return job_costing_text, labor_dist_text


def fill_day(page: Page, block: DayBlock, heading_index: int):
    """Fill in all entries for one day-block. `heading_index` is this day's
    absolute position (0-13) among the 14 date headings on the Period view,
    in DOM order — Week 1 Sun..Sat are indices 0-6, Week 2 Sun..Sat are 7-13.
    We match by this POSITION, not by day name text (both weeks have the
    same 7 weekday names, so text matching alone would be ambiguous) and
    not by calendar date (per your rule that the sheet and Paychex don't
    always line up on literal dates).

    Adds extra rows via 'Add Entry' as needed. Fills each row's Type/Hours/
    Note directly, then clicks that row's Org button to open the Edit
    Details panel and set Job Costing + Labor Distribution, then Saves —
    one row at a time, top to bottom, so "the most recently added row" is
    always unambiguous.

    NOTE: the locators here mirror the DOM structure observed manually
    against the live Paychex UI on 2026-08-25 (ARIA roles: listbox/option
    for Type, textbox for Hours/Note, button for the Org link and for
    Save/Cancel, and a Filter textbox + option list inside each picker
    modal). Paychex can change its markup without notice — if a selector
    stops matching, re-record it with `playwright codegen` against a
    logged-in tab and patch the relevant helper function; the overall
    per-row flow (fill grid fields -> open Org panel -> set 2 codes ->
    Save) should still hold.
    """
    if block.is_unlabeled_total_only:
        rows_needed = [Entry(None, None, None, block.header_total)]
    elif block.entries:
        rows_needed = block.entries
    else:
        print(f"  Week {block.week} {block.day_name}: 0h, nothing to enter")
        return

    print(f"  Week {block.week} {block.day_name}: {block.header_total}h, {len(rows_needed)} row(s)")

    heading = get_date_group_rows(page).nth(heading_index)
    container = day_container(heading)

    for i, entry in enumerate(rows_needed):
        if i > 0:
            container.get_by_text("Add Entry", exact=True).click()
            page.wait_for_timeout(400)

        is_pto_row = block.is_unlabeled_total_only
        set_pay_type(container, "PTO" if is_pto_row else "Work")

        # Best-effort: each row exposes exactly 2 plain textboxes, Hours then
        # Note, in that left-to-right DOM order — so for the i-th row they're
        # textboxes 2i and 2i+1 in the container. VERIFY THIS on your first
        # real run (watch the browser) — if Hours and Note land in swapped
        # fields, flip the two lines below.
        textboxes = container.get_by_role("textbox")
        hours_box = textboxes.nth(2 * i)
        hours_box.fill(f"{entry.hours:.2f}")

        if entry.note:
            note_box = textboxes.nth(2 * i + 1)
            note_box.fill(entry.note)

        if is_pto_row:
            continue  # Org stays "Unassigned", no Job Costing / Labor Distribution needed

        job_costing_text, labor_dist_text = resolve_codes(
            entry.job_category, entry.task_code, block.week, block.day_name, entry.note
        )

        container.get_by_role("button", name="Unassigned", exact=True).last.click()
        page.wait_for_timeout(600)

        three_digit = re.search(r"\d{3}", entry.job_category)
        job_filter_term = three_digit.group(0) if three_digit else job_costing_text[:10]

        page.get_by_text("Job Costing", exact=True).click()
        page.wait_for_timeout(500)
        page.get_by_placeholder(re.compile("Filter", re.I)).fill(job_filter_term)
        page.get_by_role("option", name=job_costing_text, exact=True).click()

        labor_filter_term = " ".join(labor_dist_text.split(" ")[:2])  # e.g. "ADV-02 Complete" or "BS 23"

        page.get_by_text("Labor Distribution", exact=True).click()
        page.wait_for_timeout(500)
        page.get_by_placeholder(re.compile("Filter", re.I)).fill(labor_filter_term)
        page.get_by_role("option", name=re.compile(re.escape(labor_dist_text))).first.click()

        page.get_by_role("button", name="Save", exact=True).click()
        page.wait_for_timeout(600)


def dry_run_plan(weeks: dict, which: str):
    print("\n=== DRY RUN — plan only, nothing will be clicked ===")
    for week_num, blocks in weeks.items():
        if which != "both" and week_num != int(which):
            continue
        for b in blocks:
            if b.is_unlabeled_total_only:
                print(f"Week {week_num} {b.day_name}: 1 row -> Type=PTO, "
                      f"Hours={b.header_total}, Org=Unassigned, no note")
                continue
            for e in b.entries:
                if e.job_category is None:
                    continue
                job_costing_text = JOB_COSTING_MAP.get(e.job_category)
                labor_dist_text = LABOR_DIST_MAP.get(e.task_code)
                if job_costing_text is None or labor_dist_text is None:
                    missing = []
                    if job_costing_text is None:
                        missing.append(f"JOB_COSTING_MAP[{e.job_category!r}]")
                    if labor_dist_text is None:
                        missing.append(f"LABOR_DIST_MAP[{e.task_code!r}]")
                    print(f"Week {week_num} {b.day_name}: Hours={e.hours} "
                          f"Note='{e.note}'  <<< NO MAPPING for {' and '.join(missing)} — "
                          f"add before running for real")
                else:
                    print(f"Week {week_num} {b.day_name}: Type=Work Hours={e.hours} "
                          f"JobCosting='{job_costing_text}' LaborDist='{labor_dist_text}' Note='{e.note}'")
    print("=== END DRY RUN ===\n")


def posthoc_crosscheck(page: Page, weeks: dict, which: str):
    print("\n=== POST-FILL CROSS-CHECK ===")
    sheet_total = period_total(weeks, which)
    try:
        text = page.get_by_text(re.compile(r"^\d+(\.\d+)?h$")).first.text_content()
        paychex_total = float(text.replace("h", "").strip())
    except Exception:
        print("  Couldn't read Paychex's TOTAL HOURS off the page automatically — "
              "compare by eye: it's in the top-right of the Period view.")
        print(f"  Spreadsheet says the period should total: {sheet_total}h")
        return
    print(f"  Spreadsheet total : {sheet_total}h")
    print(f"  Paychex TOTAL HOURS: {paychex_total}h")
    if abs(sheet_total - paychex_total) > 0.01:
        print("  MISMATCH — do not submit yet. Something was skipped or double-entered. "
              "Scroll through the Period view and compare against the spreadsheet by day.")
    else:
        print("  MATCH — totals agree. Still review the itemized rows before you hit Submit yourself.")
    print("=== END CROSS-CHECK ===\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sheet", help="Path to the downloaded .xlsx of your tracking spreadsheet")
    ap.add_argument("--week", choices=["1", "2", "both"], help="Which week(s) of the period to fill")
    ap.add_argument("--dry-run", action="store_true", help="Print the fill plan, click nothing")
    ap.add_argument("--dump-lists", action="store_true",
                     help="One-time: print every Job Costing / Labor Distribution option Paychex has")
    args = ap.parse_args()

    if args.dump_lists:
        with sync_playwright() as p:
            page = attach_to_paychex_page(p)
            dump_option_lists(page)
        return

    if not args.sheet or not args.week:
        ap.error("--sheet and --week are required unless using --dump-lists")

    weeks = parse_spreadsheet(args.sheet)
    if not preflight_check(weeks):
        print("Pre-flight check failed — fix the spreadsheet (or this script's parsing) before continuing.")
        sys.exit(1)

    if args.dry_run:
        dry_run_plan(weeks, args.week)
        return

    with sync_playwright() as p:
        page = attach_to_paychex_page(p)
        get_date_group_rows(page)  # sanity-check count, prints a warning if layout looks off

        selected_weeks = [1, 2] if args.week == "both" else [int(args.week)]
        print(f"\n=== FILLING Week(s) {selected_weeks} ===")
        for week_num in selected_weeks:
            week_offset = 0 if week_num == 1 else 7   # Week 2 headings start at absolute index 7
            for day_pos, block in enumerate(weeks[week_num]):
                fill_day(page, block, heading_index=week_offset + day_pos)

        posthoc_crosscheck(page, weeks, args.week)
        print("Done. Nothing was submitted — review the draft in Paychex and click Submit yourself when ready.")


if __name__ == "__main__":
    main()
