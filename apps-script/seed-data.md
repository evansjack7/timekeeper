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

```
code	label	active
02	Technical Assistance	TRUE
08	Staff Meetings	TRUE
13	General	TRUE
23	Pedestrian safety education	TRUE
27	NB Local Advocacy	TRUE
38	Ebike Promotion	TRUE
34	Coordinating Learning Network	TRUE
```

## JobTaskCodes tab

```
jobCode	taskCode
132	02
132	34
132	08
132	13
100	08
100	13
168	02
168	23
168	08
168	13
228	27
228	08
228	13
172	02
172	08
172	13
```

## Entries tab

Just the header row — this fills up as you log time:

```
id	workDate	jobCode	taskCode	hours	note	createdAt
```
