import Link from "next/link";
import { buildReport } from "@/lib/report";
import { weekRange, payPeriodRange, shiftWeek, shiftPayPeriod } from "@/lib/pay-periods";

export const dynamic = "force-dynamic";

function fmt(d: Date) {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

type SearchParams = { mode?: string; offset?: string };

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { mode: modeParam, offset: offsetParam } = await searchParams;
  const mode = modeParam === "biweekly" ? "biweekly" : "weekly";
  const offset = Number(offsetParam ?? 0) || 0;

  const anchor = mode === "weekly" ? shiftWeek(new Date(), offset) : shiftPayPeriod(new Date(), offset);
  const { start, end } = mode === "weekly" ? weekRange(anchor) : payPeriodRange(anchor);

  const rows = await buildReport(start, end);
  const totalHours = rows.reduce((sum, r) => sum + r.combinedHours, 0);

  const csvHref = `/api/report?start=${isoDate(start)}&end=${isoDate(end)}&format=csv`;
  const otherModeHref = `/report?mode=${mode === "weekly" ? "biweekly" : "weekly"}&offset=0`;
  const prevHref = `/report?mode=${mode}&offset=${offset - 1}`;
  const nextHref = `/report?mode=${mode}&offset=${offset + 1}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Report</h1>
        <Link href={otherModeHref} className="text-sm underline">
          Switch to {mode === "weekly" ? "biweekly (pay period)" : "weekly (Sun–Sat)"}
        </Link>
      </div>

      <div className="flex items-center justify-between text-sm">
        <Link href={prevHref} className="rounded border border-black/10 px-3 py-1 hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5">
          &larr; Previous
        </Link>
        <span className="font-medium">
          {fmt(start)} &ndash; {fmt(end)}
        </span>
        <Link href={nextHref} className="rounded border border-black/10 px-3 py-1 hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5">
          Next &rarr;
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm opacity-60">Nothing logged in this period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/10 text-left dark:border-white/10">
                <th className="py-2 pr-2">Grant / Job Code</th>
                <th className="py-2 pr-2">Task Code</th>
                <th className="py-2 pr-2 text-right">Hours</th>
                <th className="py-2">Notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.jobCode}-${r.taskCode}`} className="border-b border-black/5 dark:border-white/5">
                  <td className="py-2 pr-2 whitespace-nowrap">{r.jobCode} {r.jobTitle}</td>
                  <td className="py-2 pr-2 whitespace-nowrap">{r.taskCode} {r.taskLabel}</td>
                  <td className="py-2 pr-2 text-right font-mono">{r.combinedHours.toFixed(2)}</td>
                  <td className="py-2 opacity-80">{r.combinedNotes}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <td className="py-2" colSpan={2}>Total</td>
                <td className="py-2 text-right font-mono">{totalHours.toFixed(2)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <a href={csvHref} className="inline-block rounded border border-black/10 px-3 py-1.5 text-sm hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5">
        Download CSV
      </a>
    </div>
  );
}
