import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCheckInState } from "@/lib/checkin";
import { CheckInControls } from "@/components/checkin-controls";
import { PushOptIn } from "@/components/push-opt-in";

export const dynamic = "force-dynamic";

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export default async function DashboardPage() {
  const today = startOfToday();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const [entries, checkInState] = await Promise.all([
    prisma.timeEntry.findMany({
      where: { workDate: { gte: today, lt: tomorrow } },
      include: { job: true, taskCode: true },
      orderBy: { createdAt: "desc" },
    }),
    getCheckInState(),
  ]);

  const totalHoursToday = entries.reduce((sum, e) => sum + e.hours, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Today</h1>
        <Link
          href="/log"
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Log time
        </Link>
      </div>

      <PushOptIn />

      <section className="space-y-2">
        <h2 className="text-sm font-medium opacity-70">
          {totalHoursToday.toFixed(2)}h logged today
        </h2>
        {entries.length === 0 ? (
          <p className="text-sm opacity-60">Nothing logged yet today.</p>
        ) : (
          <ul className="divide-y divide-black/10 dark:divide-white/10">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                <div>
                  <span className="font-medium">
                    {e.job.code} {e.job.title}
                  </span>
                  <span className="opacity-60"> &middot; {e.taskCode.code} {e.taskCode.label}</span>
                  {e.note && <p className="opacity-70">{e.note}</p>}
                </div>
                <span className="font-mono">{e.hours.toFixed(2)}h</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CheckInControls />

      {checkInState.nextPromptAt && (
        <p className="text-xs opacity-50">
          Next check-in prompt: {new Date(checkInState.nextPromptAt).toLocaleString()}
        </p>
      )}
    </div>
  );
}
