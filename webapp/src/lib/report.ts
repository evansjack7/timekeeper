import { prisma } from "@/lib/prisma";

export type ReportRow = {
  jobCode: string;
  jobTitle: string;
  taskCode: string;
  taskLabel: string;
  combinedHours: number;
  combinedNotes: string; // <= 100 chars
};

const NOTE_LIMIT = 100;

// Combines a list of per-entry notes into one string within NOTE_LIMIT chars.
// Joins with "; ", dedupes exact repeats, truncates with an ellipsis if needed.
function combineNotes(notes: string[]): string {
  const deduped = [...new Set(notes.map((n) => n.trim()).filter(Boolean))];
  const joined = deduped.join("; ");
  if (joined.length <= NOTE_LIMIT) return joined;
  return joined.slice(0, NOTE_LIMIT - 1).trimEnd() + "…";
}

// Rolls up TimeEntry rows in [start, end] (inclusive) by (job, taskCode):
// sums hours, combines notes. This is the "Grant Title / Job Code / Combined
// Hours / Combined task notes" output the report pages and CSV export use.
export async function buildReport(start: Date, end: Date): Promise<ReportRow[]> {
  const entries = await prisma.timeEntry.findMany({
    where: { workDate: { gte: start, lte: end } },
    include: { job: true, taskCode: true },
    orderBy: [{ job: { code: "asc" } }, { taskCode: { code: "asc" } }],
  });

  const groups = new Map<string, { job: typeof entries[number]["job"]; taskCode: typeof entries[number]["taskCode"]; hours: number; notes: string[] }>();

  for (const e of entries) {
    const key = `${e.jobId}:${e.taskCodeId}`;
    const g = groups.get(key);
    if (g) {
      g.hours += e.hours;
      if (e.note) g.notes.push(e.note);
    } else {
      groups.set(key, { job: e.job, taskCode: e.taskCode, hours: e.hours, notes: e.note ? [e.note] : [] });
    }
  }

  return [...groups.values()]
    .map((g) => ({
      jobCode: g.job.code,
      jobTitle: g.job.title,
      taskCode: g.taskCode.code,
      taskLabel: g.taskCode.label,
      combinedHours: Math.round(g.hours * 100) / 100,
      combinedNotes: combineNotes(g.notes),
    }))
    .sort((a, b) => (a.jobCode + a.taskCode).localeCompare(b.jobCode + b.taskCode));
}

export function toCsv(rows: ReportRow[]): string {
  const header = "Grant Title,Job Code,Task Code,Task Label,Combined Hours,Combined Task Notes";
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [esc(r.jobTitle), esc(r.jobCode), esc(r.taskCode), esc(r.taskLabel), r.combinedHours, esc(r.combinedNotes)].join(",")
  );
  return [header, ...lines].join("\n");
}
