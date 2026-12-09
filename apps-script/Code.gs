/**
 * Time Tracker — Apps Script backend.
 *
 * Bind this script to a Google Sheet (Extensions > Apps Script) with these
 * tabs/headers (see ../docs/README or the main README for the full setup):
 *   Jobs:         code | title | active
 *   TaskCodes:    code | label | active
 *   JobTaskCodes: jobCode | taskCode
 *   Entries:      id | workDate | jobCode | taskCode | hours | note | createdAt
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

function readTable_(name) {
  var sh = sheet_(name);
  var values = sh.getDataRange().getValues();
  if (values.length === 0) return [];
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    if (row.join("") === "") continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) obj[headers[c]] = row[c];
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

// ===== Jobs / task codes / mapping =====

function bootstrap_() {
  var jobs = readTable_("Jobs").filter(function (j) { return j.active !== false && j.active !== "FALSE"; });
  var taskCodes = readTable_("TaskCodes").filter(function (t) { return t.active !== false && t.active !== "FALSE"; });
  var jobTaskCodes = readTable_("JobTaskCodes");
  return { jobs: jobs, taskCodes: taskCodes, jobTaskCodes: jobTaskCodes };
}

function upsertJob_(p) {
  var sh = sheet_("Jobs");
  var values = sh.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (values[i][0] === p.code) {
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
    if (values[i][0] === p.code) {
      if (p.label) sh.getRange(i + 1, 2).setValue(p.label);
      if (p.active !== undefined) sh.getRange(i + 1, 3).setValue(p.active !== "false");
      return { ok: true, created: false };
    }
  }
  sh.appendRow([p.code, p.label || "", p.active === "false" ? false : true]);
  return { ok: true, created: true };
}

function setMapping_(p) {
  var sh = sheet_("JobTaskCodes");
  var values = sh.getDataRange().getValues();
  var enabled = p.enabled !== "false" && p.enabled !== false;
  for (var i = 1; i < values.length; i++) {
    if (values[i][0] === p.jobCode && values[i][1] === p.taskCode) {
      if (!enabled) sh.deleteRow(i + 1);
      return { ok: true };
    }
  }
  if (enabled) sh.appendRow([p.jobCode, p.taskCode]);
  return { ok: true };
}

// ===== Entries =====

function logEntry_(p) {
  var workDate = p.workDate || todayStr_();
  var hours = Number(p.hours);
  if (!p.jobCode || !p.taskCode || !hours || hours <= 0) {
    throw new Error("jobCode, taskCode, and a positive hours value are required");
  }
  var note = (p.note || "").toString().slice(0, 300);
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
  var entries = readTable_("Entries").filter(function (e) { return toDateStr_(e.workDate) === today; });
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
  var entries = readTable_("Entries").filter(function (e) {
    var d = toDateStr_(e.workDate);
    return d >= startStr && d <= endStr;
  });
  var jobs = indexByCode_(readTable_("Jobs"), "code");
  var taskCodes = indexByCode_(readTable_("TaskCodes"), "code");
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
    var task = taskCodes[g.taskCode] || { label: g.taskCode };
    return {
      jobCode: g.jobCode,
      jobTitle: job.title,
      taskCode: g.taskCode,
      taskLabel: task.label,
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
  var entries = readTable_("Entries").filter(function (e) {
    var d = toDateStr_(e.workDate);
    return d >= startStr && d <= endStr;
  });
  var jobs = indexByCode_(readTable_("Jobs"), "code");
  var taskCodes = indexByCode_(readTable_("TaskCodes"), "code");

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
      var task = taskCodes[g.taskCode] || { label: g.taskCode };
      return {
        jobCode: g.jobCode,
        jobTitle: job.title,
        taskCode: g.taskCode,
        taskLabel: task.label,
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
