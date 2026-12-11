/**
 * Time Tracker — Apps Script backend.
 *
 * Bind this script to a Google Sheet (Extensions > Apps Script) with these
 * tabs (see ../docs/README or the main README for the full setup):
 *
 *   Jobs:    code | title | active
 *   Entries: id | workDate | jobCode | taskCode | hours | note | createdAt
 *
 *   TaskCodes: a job x task-code MATRIX, not a plain list — this is the
 *   relationship table, replacing what used to be a separate TaskCodes +
 *   JobTaskCodes pair. Columns A-C are fixed (code | label | description),
 *   then one column per job, headed by that job's code as the first word
 *   (anything after it is just a human-readable label, e.g. "132 CCRPC
 *   Gen" — only the leading "132" is actually read). A cell is TRUE where
 *   that task code applies to that job's column, blank/empty otherwise.
 *   Example:
 *
 *     code  label                   description        132 CCRPC Gen  133 CCRPC Policy
 *     02    Technical Assistance    General TA, ...     TRUE           TRUE
 *     04    Support Committees, ... (optional)           TRUE
 *
 *   To retire a code: clear every job column for its row (or delete the
 *   row entirely). There's no separate active flag for task codes — the
 *   matrix itself is the only source of truth, which is the point: one
 *   place to look, nothing to fall out of sync.
 *
 * Code columns don't need Plain Text formatting — padCode_() below
 * normalizes a leading zero back on read even if Sheets silently stored
 * "02" as the number 2.
 *
 * Deploy as a Web App (Execute as: Me, Who has access: Anyone) and paste the
 * resulting /exec URL into docs/api.js.
 *
 * Script Properties (Project Settings > Script Properties):
 *   CHAT_WEBHOOK_URL         (required for check-in pings) — Google Chat
 *                            incoming webhook URL.
 *   APP_URL                  (optional) — the GitHub Pages URL, included in
 *                            the chat message as a link.
 *   WORKDAY_START_HOUR       (default 8)
 *   WORKDAY_END_HOUR         (default 18)
 *   DEFAULT_CHECKIN_INTERVAL_HOURS (default 3)
 *
 * Also add a time-driven trigger (Triggers > Add Trigger) on
 * sendCheckInIfDue, event source "Time-driven", type "Hour timer", every
 * hour — the function itself filters down to weekday working hours, so an
 * hourly trigger is all that's needed.
 */

var NOTE_LIMIT = 100;

function getProp_(key, fallback) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return v === null || v === undefined || v === "" ? fallback : v;
}

function WORKDAY_START_HOUR_() { return Number(getProp_("WORKDAY_START_HOUR", "8")); }
function WORKDAY_END_HOUR_() { return Number(getProp_("WORKDAY_END_HOUR", "18")); }
function DEFAULT_CHECKIN_INTERVAL_HOURS_() { return Number(getProp_("DEFAULT_CHECKIN_INTERVAL_HOURS", "3")); }

// ===== Sheet helpers =====

function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) throw new Error("Missing sheet tab: " + name);
  return sh;
}

// Google Sheets silently stores a typed-in "02" as the number 2 unless the
// cell is formatted as Plain Text — easy to not notice. Normalizing every
// code field on read (rather than relying on Sheet formatting) means a
// leading zero never gets lost regardless of how the cell is stored.
function padCode_(v, width) {
  var s = String(v).trim();
  if (width) while (s.length < width) s = "0" + s;
  return s;
}

// codeFields: optional { headerName: width } — any matching column is run
// through padCode_ (width 0/undefined just stringifies, no padding).
function readTable_(name, codeFields) {
  var sh = sheet_(name);
  var values = sh.getDataRange().getValues();
  if (values.length === 0) return [];
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (row.join("") === "") continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      var header = headers[c];
      var val = row[c];
      if (codeFields && Object.prototype.hasOwnProperty.call(codeFields, header)) {
        val = padCode_(val, codeFields[header]);
      }
      obj[header] = val;
    }
    rows.push(obj);
  }
  return rows;
}

function appendRow_(name, obj, headerOrder) {
  var sh = sheet_(name);
  var row = headerOrder.map(function (h) { return obj[h] !== undefined ? obj[h] : ""; });
  sh.appendRow(row);
}

function toDateStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd");
  return String(v).slice(0, 10);
}

function todayStr_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
}

function indexByCode_(rows, key) {
  var out = {};
  rows.forEach(function (r) { out[r[key]] = r; });
  return out;
}

// ===== HTTP entry points =====

function doGet(e) {
  try {
    var action = e.parameter.action;
    if (action === "bootstrap") return json_(bootstrap_());
    if (action === "today") return json_(today_());
    if (action === "report") {
      var rows = buildReport_(e.parameter.start, e.parameter.end);
      if (e.parameter.format === "csv") return csv_(rows);
      return json_({ rows: rows });
    }
    if (action === "period") {
      return json_(computePeriod_(e.parameter.type, e.parameter.date, Number(e.parameter.delta || 0)));
    }
    if (action === "periodDays") {
      return json_({ days: periodBreakdown_(e.parameter.start, e.parameter.end) });
    }
    if (action === "paychexCsv") {
      return paychexCsv_(e.parameter.start, e.parameter.end);
    }
    return json_({ error: "Unknown action: " + action });
  } catch (err) {
    return json_({ error: String(err) });
  }
}

function doPost(e) {
  try {
    var action = e.parameter.action;
    if (action === "logEntry") return json_(logEntry_(e.parameter));
    if (action === "deleteEntry") return json_(deleteEntry_(e.parameter.id));
    if (action === "defer") return json_(deferCheckIn_(Number(e.parameter.hours)));
    if (action === "done") return json_(markDoneForToday_());
    if (action === "upsertJob") return json_(upsertJob_(e.parameter));
    if (action === "upsertTaskCode") return json_(upsertTaskCode_(e.parameter));
    if (action === "setMapping") return json_(setMapping_(e.parameter));
    return json_({ error: "Unknown action: " + action });
  } catch (err) {
    return json_({ error: String(err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function csv_(rows) {
  var header = "Grant Title,Job Code,Task Code,Task Label,Combined Hours,Combined Task Notes";
  var esc = function (s) { return '"' + String(s).replace(/"/g, '""') + '"'; };
  var lines = rows.map(function (r) {
    return [esc(r.jobTitle), esc(r.jobCode), esc(r.taskCode), esc(r.taskLabel), r.combinedHours, esc(r.combinedNotes)].join(",");
  });
  return ContentService.createTextOutput([header].concat(lines).join("\n")).setMimeType(ContentService.MimeType.CSV);
}

// Per-day, per-job/task CSV for a date range (meant to be a pay period),
// in the long/tidy shape ../fill_timecard.py's CSV parser expects: one row
// per (date, job, task) with job/task spelled out as "{code} {title}" —
// exactly the text JOB_COSTING_MAP/LABOR_DIST_MAP are keyed on in that
// script, so no re-keying is needed on that end. A leading "# ..." comment
// line carries the period's start/end so fill_timecard.py can split the 14
// days into Week 1 / Week 2 without having to see every date (a day with
// no entries just has no rows here). Days with no entries are omitted
// entirely — this app has no concept of an un-itemized "whole day" total
// (e.g. PTO), so that case from the original xlsx-based workflow isn't
// produced here; fill_timecard.py's parser still supports a hand-added
// blank-job/task row for that if Jack edits the CSV before running it.
function paychexCsv_(startStr, endStr) {
  var days = periodBreakdown_(startStr, endStr);
  var esc = function (s) { return '"' + String(s).replace(/"/g, '""') + '"'; };
  var lines = ["# Timekeeper export for Paychex timecard fill -- pay period " + startStr + " to " + endStr];
  lines.push("date,job_category,task_code,hours,note");
  days.forEach(function (day) {
    day.lines.forEach(function (l) {
      var jobCategory = l.jobCode + " " + l.jobTitle;
      var taskCode = l.taskCode + " " + l.taskLabel;
      lines.push([day.date, esc(jobCategory), esc(taskCode), l.hours, esc(l.note || "")].join(","));
    });
  });
  return ContentService.createTextOutput(lines.join("\n")).setMimeType(ContentService.MimeType.CSV);
}

// ===== Jobs / task codes / mapping =====

// Parses the TaskCodes matrix sheet (see header comment for its shape) into
// { taskCodes: [{code,label,description}], jobTaskCodes: [{jobCode,taskCode}] }
// — the same shapes the rest of this file (and the frontend) already expect,
// so only this one function needs to know the sheet is a matrix rather than
// a plain list.
function readTaskMatrix_() {
  var sh = sheet_("TaskCodes");
  var values = sh.getDataRange().getValues();
  if (values.length === 0) return { taskCodes: [], jobTaskCodes: [] };

  var headers = values[0];
  var jobCols = []; // [{ index, jobCode }], columns D onward (index >= 3)
  for (var c = 3; c < headers.length; c++) {
    var header = String(headers[c] || "").trim();
    if (!header) continue;
    jobCols.push({ index: c, jobCode: padCode_(header.split(/\s+/)[0]) });
  }

  var taskCodes = [];
  var jobTaskCodes = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (row.join("") === "") continue;
    var code = padCode_(row[0], 2);
    taskCodes.push({ code: code, label: row[1] || "", description: row[2] || "" });
    jobCols.forEach(function (jc) {
      var cell = row[jc.index];
      if (cell === true || String(cell).trim().toUpperCase() === "TRUE") {
        jobTaskCodes.push({ jobCode: jc.jobCode, taskCode: code });
      }
    });
  }
  return { taskCodes: taskCodes, jobTaskCodes: jobTaskCodes, jobCols: jobCols };
}

function bootstrap_() {
  var jobs = readTable_("Jobs", { code: 0 }).filter(function (j) { return j.active !== false && j.active !== "FALSE"; });
  var matrix = readTaskMatrix_();
  return { jobs: jobs, taskCodes: matrix.taskCodes, jobTaskCodes: matrix.jobTaskCodes };
}

function upsertJob_(p) {
  var sh = sheet_("Jobs");
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (padCode_(values[i][0]) === p.code) {
      if (p.title) sh.getRange(i + 1, 2).setValue(p.title);
      if (p.active !== undefined) sh.getRange(i + 1, 3).setValue(p.active !== "false");
      return { ok: true, created: false };
    }
  }
  sh.appendRow([p.code, p.title || "", p.active === "false" ? false : true]);
  return { ok: true, created: true };
}

function upsertTaskCode_(p) {
  var sh = sheet_("TaskCodes");
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (padCode_(values[i][0], 2) === p.code) {
      if (p.label) sh.getRange(i + 1, 2).setValue(p.label);
      if (p.description !== undefined) sh.getRange(i + 1, 3).setValue(p.description);
      return { ok: true, created: false };
    }
  }
  sh.appendRow([p.code, p.label || "", p.description || ""]);
  return { ok: true, created: true };
}

// Flips the TRUE/blank cell at the intersection of a task code's row and a
// job's column in the TaskCodes matrix. Adds a new column (headed with the
// job's code + title, from the Jobs tab) if that job doesn't have one yet.
function setMapping_(p) {
  var sh = sheet_("TaskCodes");
  var values = sh.getDataRange().getValues();
  var headers = values[0];

  var colIndex = -1;
  for (var c = 3; c < headers.length; c++) {
    var header = String(headers[c] || "").trim();
    if (header && padCode_(header.split(/\s+/)[0]) === p.jobCode) {
      colIndex = c;
      break;
    }
  }
  if (colIndex === -1) {
    var job = readTable_("Jobs", { code: 0 }).filter(function (j) { return j.code === p.jobCode; })[0];
    colIndex = headers.length;
    sh.getRange(1, colIndex + 1).setValue(p.jobCode + (job ? " " + job.title : ""));
  }

  var enabled = p.enabled !== "false" && p.enabled !== false;
  for (var r = 1; r < values.length; r++) {
    if (padCode_(values[r][0], 2) === p.taskCode) {
      sh.getRange(r + 1, colIndex + 1).setValue(enabled ? true : "");
      return { ok: true };
    }
  }
  return { ok: false, error: "Unknown task code: " + p.taskCode };
}

// ===== Entries =====

function logEntry_(p) {
  var workDate = p.workDate || todayStr_();
  var hours = Number(p.hours);
  if (!p.jobCode || !p.taskCode || !hours || hours <= 0) {
    throw new Error("jobCode, taskCode, and a positive hours value are required");
  }
  var note = (p.note || "").toString().slice(0, NOTE_LIMIT);
  var id = Utilities.getUuid();
  appendRow_(
    "Entries",
    { id: id, workDate: workDate, jobCode: p.jobCode, taskCode: p.taskCode, hours: hours, note: note, createdAt: new Date().toISOString() },
    ["id", "workDate", "jobCode", "taskCode", "hours", "note", "createdAt"]
  );
  return { ok: true, id: id };
}

function deleteEntry_(id) {
  var sh = sheet_("Entries");
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (values[i][0] === id) {
      sh.deleteRow(i + 1);
      return { ok: true };
    }
  }
  return { ok: false, error: "not found" };
}

function today_() {
  var today = todayStr_();
  var entries = readTable_("Entries", { jobCode: 0, taskCode: 2 }).filter(function (e) { return toDateStr_(e.workDate) === today; });
  var total = 0;
  entries.forEach(function (e) { total += Number(e.hours) || 0; });
  var state = getCheckInState_();
  return {
    entries: entries.map(function (e) {
      return { id: e.id, jobCode: e.jobCode, taskCode: e.taskCode, hours: Number(e.hours), note: e.note };
    }),
    totalHours: Math.round(total * 100) / 100,
    dueNow: isDueNow_(state),
    nextPromptAt: state.nextPromptAt,
    doneForDate: state.doneForDate,
  };
}

// ===== Report =====

function combineNotes_(notes) {
  var seen = {};
  var deduped = [];
  notes.forEach(function (n) {
    var t = n.trim();
    if (t && !seen[t]) {
      seen[t] = true;
      deduped.push(t);
    }
  });
  var joined = deduped.join("; ");
  if (joined.length <= NOTE_LIMIT) return joined;
  return joined.slice(0, NOTE_LIMIT - 1).replace(/\s+$/, "") + "…";
}

function buildReport_(startStr, endStr) {
  var entries = readTable_("Entries", { jobCode: 0, taskCode: 2 }).filter(function (e) {
    var d = toDateStr_(e.workDate);
    return d >= startStr && d <= endStr;
  });
  var jobs = indexByCode_(readTable_("Jobs", { code: 0 }), "code");
  var taskCodes = indexByCode_(readTaskMatrix_().taskCodes, "code");
  var groups = {};
  entries.forEach(function (e) {
    var key = e.jobCode + ":" + e.taskCode;
    if (!groups[key]) groups[key] = { jobCode: e.jobCode, taskCode: e.taskCode, hours: 0, notes: [] };
    groups[key].hours += Number(e.hours) || 0;
    if (e.note) groups[key].notes.push(String(e.note));
  });
  var rows = Object.keys(groups).map(function (key) {
    var g = groups[key];
    var job = jobs[g.jobCode] || { title: g.jobCode };
    var task = taskCodes[g.taskCode] || { label: g.taskCode, description: "" };
    return {
      jobCode: g.jobCode,
      jobTitle: job.title,
      taskCode: g.taskCode,
      taskLabel: task.label,
      taskDescription: task.description || "",
      combinedHours: Math.round(g.hours * 100) / 100,
      combinedNotes: combineNotes_(g.notes),
    };
  });
  rows.sort(function (a, b) { return (a.jobCode + a.taskCode).localeCompare(b.jobCode + b.taskCode); });
  return rows;
}

// Per-day breakdown for [start,end] (inclusive, YYYY-MM-DD), for the
// home-screen calendar strip — every day in range, including empty ones,
// each with its total hours and a compact per-job/task-code line list
// (grouped same as buildReport_, but scoped to that one day).
function periodBreakdown_(startStr, endStr) {
  var entries = readTable_("Entries", { jobCode: 0, taskCode: 2 }).filter(function (e) {
    var d = toDateStr_(e.workDate);
    return d >= startStr && d <= endStr;
  });
  var jobs = indexByCode_(readTable_("Jobs", { code: 0 }), "code");
  var taskCodes = indexByCode_(readTaskMatrix_().taskCodes, "code");

  var byDate = {};
  entries.forEach(function (e) {
    var d = toDateStr_(e.workDate);
    if (!byDate[d]) byDate[d] = {};
    var key = e.jobCode + ":" + e.taskCode;
    if (!byDate[d][key]) byDate[d][key] = { jobCode: e.jobCode, taskCode: e.taskCode, hours: 0, notes: [] };
    byDate[d][key].hours += Number(e.hours) || 0;
    if (e.note) byDate[d][key].notes.push(String(e.note));
  });

  var days = [];
  var cursor = new Date(startStr + "T00:00:00");
  var end = new Date(endStr + "T00:00:00");
  while (cursor.getTime() <= end.getTime()) {
    var dateStr = toDateStr_(cursor);
    var groups = byDate[dateStr] || {};
    var lines = Object.keys(groups).map(function (key) {
      var g = groups[key];
      var job = jobs[g.jobCode] || { title: g.jobCode };
      var task = taskCodes[g.taskCode] || { label: g.taskCode, description: "" };
      return {
        jobCode: g.jobCode,
        jobTitle: job.title,
        taskCode: g.taskCode,
        taskLabel: task.label,
        taskDescription: task.description || "",
        hours: Math.round(g.hours * 100) / 100,
        note: combineNotes_(g.notes),
      };
    });
    lines.sort(function (a, b) { return (a.jobCode + a.taskCode).localeCompare(b.jobCode + b.taskCode); });
    var total = lines.reduce(function (sum, l) { return sum + l.hours; }, 0);
    days.push({ date: dateStr, totalHours: Math.round(total * 100) / 100, lines: lines });
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

// ===== Pay period / week range math =====

var MS_PER_DAY = 24 * 60 * 60 * 1000;

function startOfWeekSunday_(date) {
  var d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function payPeriodAnchor_() {
  // Default anchors to 2026-11-29 (a Sunday) — the start of the pay period
  // that was current as of Dec 9, 2026 (confirmed ending Sat Dec 12, 2026).
  // Override with script properties if your actual Paychex boundary drifts.
  var y = Number(getProp_("PAY_PERIOD_ANCHOR_YEAR", "2026"));
  var m = Number(getProp_("PAY_PERIOD_ANCHOR_MONTH", "11")) - 1;
  var d = Number(getProp_("PAY_PERIOD_ANCHOR_DAY", "29"));
  return new Date(y, m, d);
}

// type: "week" (Sunday-Saturday) or "pay" (14-day period anchored to
// PAY_PERIOD_ANCHOR_*). date: YYYY-MM-DD reference date (default today).
// delta: how many periods to shift forward(+)/back(-) from the one containing `date`.
function computePeriod_(type, dateStr, delta) {
  var ref = dateStr ? new Date(dateStr + "T00:00:00") : new Date();
  if (type === "pay") {
    var anchor = payPeriodAnchor_();
    var daysSinceAnchor = Math.floor((ref.getTime() - anchor.getTime()) / MS_PER_DAY);
    var periodsSinceAnchor = Math.floor(daysSinceAnchor / 14) + delta;
    var start = new Date(anchor.getTime() + periodsSinceAnchor * 14 * MS_PER_DAY);
    var end = new Date(start.getTime() + 13 * MS_PER_DAY);
    return { start: toDateStr_(start), end: toDateStr_(end) };
  }
  var weekStart = startOfWeekSunday_(ref);
  weekStart.setDate(weekStart.getDate() + delta * 7);
  var weekEnd = new Date(weekStart.getTime() + 6 * MS_PER_DAY);
  return { start: toDateStr_(weekStart), end: toDateStr_(weekEnd) };
}

// ===== Check-in state (PropertiesService singleton) =====

function getCheckInState_() {
  var props = PropertiesService.getScriptProperties();
  return {
    nextPromptAt: props.getProperty("nextPromptAt") || null,
    lastPromptAt: props.getProperty("lastPromptAt") || null,
    doneForDate: props.getProperty("doneForDate") || null,
  };
}

function clampToWorkday_(date) {
  var d = new Date(date);
  var startHour = WORKDAY_START_HOUR_();
  var endHour = WORKDAY_END_HOUR_();
  if (d.getHours() >= endHour) {
    d.setDate(d.getDate() + 1);
    d.setHours(startHour, 0, 0, 0);
  } else if (d.getHours() < startHour) {
    d.setHours(startHour, 0, 0, 0);
  }
  return d;
}

function deferCheckIn_(hours) {
  var next = clampToWorkday_(new Date(Date.now() + hours * 60 * 60 * 1000));
  var props = PropertiesService.getScriptProperties();
  props.setProperty("nextPromptAt", next.toISOString());
  props.deleteProperty("doneForDate");
  return { ok: true, nextPromptAt: next.toISOString() };
}

function markDoneForToday_() {
  var tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(WORKDAY_START_HOUR_(), 0, 0, 0);
  var props = PropertiesService.getScriptProperties();
  props.setProperty("doneForDate", todayStr_());
  props.setProperty("nextPromptAt", tomorrow.toISOString());
  return { ok: true };
}

function scheduleNextDefault_() {
  var next = clampToWorkday_(new Date(Date.now() + DEFAULT_CHECKIN_INTERVAL_HOURS_() * 60 * 60 * 1000));
  var props = PropertiesService.getScriptProperties();
  props.setProperty("nextPromptAt", next.toISOString());
  props.setProperty("lastPromptAt", new Date().toISOString());
}

function isDueNow_(state) {
  if (state.doneForDate === todayStr_()) return false;
  if (!state.nextPromptAt) return true;
  return new Date(state.nextPromptAt).getTime() <= Date.now();
}

// ===== Scheduled check-in (time-driven trigger, see header comment) =====

function sendCheckInIfDue() {
  var now = new Date();
  var day = now.getDay(); // 0=Sun..6=Sat
  var hour = now.getHours();
  if (day === 0 || day === 6) return;
  if (hour < WORKDAY_START_HOUR_() || hour >= WORKDAY_END_HOUR_()) return;

  var state = getCheckInState_();
  if (!isDueNow_(state)) return;

  var webhook = PropertiesService.getScriptProperties().getProperty("CHAT_WEBHOOK_URL");
  if (!webhook) {
    Logger.log("CHAT_WEBHOOK_URL script property is not set — skipping check-in ping.");
    return;
  }

  var appUrl = PropertiesService.getScriptProperties().getProperty("APP_URL") || "";
  var text = "Time check-in: what have you been working on, and for how long?" + (appUrl ? "\n" + appUrl + "/log.html" : "");

  UrlFetchApp.fetch(webhook, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ text: text }),
    muteHttpExceptions: true,
  });

  scheduleNextDefault_();
}
