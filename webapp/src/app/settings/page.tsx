import { prisma } from "@/lib/prisma";
import { SettingsManager } from "@/components/settings-manager";
import { PushOptIn } from "@/components/push-opt-in";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [jobs, taskCodes] = await Promise.all([
    prisma.job.findMany({ orderBy: { code: "asc" }, include: { taskCodes: { include: { taskCode: true } } } }),
    prisma.taskCode.findMany({ orderBy: { code: "asc" } }),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-xl font-semibold">Settings</h1>
      <PushOptIn />
      <SettingsManager jobs={jobs} taskCodes={taskCodes} />
    </div>
  );
}
