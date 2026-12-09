# Seed data to paste into the Sheet

Paste each block below directly into the corresponding tab starting at cell
A1 (select A1, paste — Sheets will spread tab-separated values into columns
and newlines into rows automatically).

## Jobs tab

```
code	title	active
132	CCRPC General	TRUE
100	Admin	TRUE
168	BSU WalkSmart	TRUE
228	Advocacy	TRUE
172	Statewide TA	TRUE
```

## TaskCodes tab — a matrix, not a plain list

Columns A-C are fixed (code | label | description). From column D on, one
column per job, headed by that job's code as the first word of the header
(the rest is just a readable label — only the leading code is actually
read). A cell is TRUE where that code applies to that job's column.

This replaces the old separate TaskCodes + JobTaskCodes tabs entirely —
**delete the JobTaskCodes tab**, it's no longer read. There's no `active`
flag either: to retire a code, blank out all its job columns or delete the
row.

Based on the original mapping (where 08/13 were used by every job), a
starting point in this shape:

```
code	label	description		132 CCRPC General	100 Admin	168 BSU WalkSmart	228 Advocacy	172 Statewide TA
02	Technical Assistance			TRUE		TRUE		TRUE
08	Staff Meetings			TRUE	TRUE	TRUE	TRUE	TRUE
13	General			TRUE	TRUE	TRUE	TRUE	TRUE
23	Pedestrian safety education				TRUE
27	NB Local Advocacy					TRUE
34	Coordinating Learning Network	TRUE
38	Ebike Promotion
```

**This is a starting point to edit, not final data** — you were already
drafting your own version of this (with richer labels/descriptions, plus a
new `133 CCRPC Policy & Tools` column not in the original job list). Treat
the table above as "same data, matrix-shaped" and build on top of it, not
as something to paste verbatim over your draft.

**Two open questions from the original data, carried over rather than
guessed at:**
- `38` (Ebike Promotion) was never actually mapped to any job in the
  original data — worth deciding which job(s) it belongs to, or dropping it.
- Is `133 CCRPC Policy & Tools` a new job alongside the existing `132`, or
  does it replace/split out of `132 CCRPC General`? If it's a real new job,
  add it to the **Jobs tab** too (code/title/active) — the matrix's column
  headers are just for human readability here, the Jobs tab is still what
  the app uses to know which jobs exist at all.

## Entries tab

Just the header row — this fills up as you log time:

```
id	workDate	jobCode	taskCode	hours	note	createdAt
```
