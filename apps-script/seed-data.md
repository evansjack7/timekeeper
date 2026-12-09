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

## TaskCodes tab

`universal` = TRUE means this code applies to every job automatically and
doesn't need a JobTaskCodes row at all. Based on which codes were already
used across every job in the original mapping, that's 08 and 13:

```
code	label	active	universal
02	Technical Assistance	TRUE	FALSE
08	Staff Meetings	TRUE	TRUE
13	General	TRUE	TRUE
23	Pedestrian safety education	TRUE	FALSE
27	NB Local Advocacy	TRUE	FALSE
38	Ebike Promotion	TRUE	FALSE
34	Coordinating Learning Network	TRUE	FALSE
```

**Note:** `38` (Ebike Promotion) was seeded originally but never actually
mapped to any job in the old JobTaskCodes list below — worth deciding which
job(s) it should belong to, or whether it's stale and should be marked
`active FALSE`.

## JobTaskCodes tab

Only non-universal, job-specific codes need a row here now — 08 and 13
apply everywhere already via the `universal` flag above, so they're left
out of this table entirely (shorter list, less to keep in sync by hand):

```
jobCode	taskCode
132	02
132	34
168	02
168	23
228	27
172	02
```

## Entries tab

Just the header row — this fills up as you log time:

```
id	workDate	jobCode	taskCode	hours	note	createdAt
```
