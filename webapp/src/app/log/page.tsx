import { prisma } from "@/lib/prisma";
import { LogForm } from "@/components/log-form";

export const dynamic = "force-dynamic";

export default async function LogPage() {
  const jobs = await prisma.job.findMany({
    where: { active: true },
    orderBy: { code: "asc" },
    include: { taskCodes: { where: { taskCode: { active: true } }, include: { taskCode: true } } },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Log time</h1>
      {jobs.length === 0 ? (
        <p className="text-sm opacity-70">
          No jobs set up yet &mdash; add one in <a className="underline" href="/settings">Settings</a> first.
        </p>
      ) : (
        <LogForm jobs={jobs} />
      )}
    </div>
  );
}
