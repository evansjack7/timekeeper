// Seeds Jobs and TaskCodes from the real codes already in use (see
// ../fill_timecard.py JOB_COSTING_MAP / LABOR_DIST_MAP). Safe to re-run —
// upserts by code, never duplicates.
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const JOBS = [
  { code: "132", title: "CCRPC General" },
  { code: "100", title: "Admin" },
  { code: "168", title: "BSU WalkSmart" },
  { code: "228", title: "Advocacy" },
  { code: "172", title: "Statewide TA" },
];

const TASK_CODES = [
  { code: "02", label: "Technical Assistance" },
  { code: "08", label: "Staff Meetings" },
  { code: "13", label: "General" },
  { code: "23", label: "Pedestrian safety education" },
  { code: "27", label: "NB Local Advocacy" },
  { code: "38", label: "Ebike Promotion" },
  { code: "34", label: "Coordinating Learning Network" },
];

// Which task codes are valid under which job. Loosely hierarchical: most
// tasks are scoped to specific jobs, but nothing stops the same task code
// from applying to several jobs (that's the point — edit freely in /settings).
const JOB_TASK_CODES: Record<string, string[]> = {
  "132": ["02", "34", "08", "13"],
  "100": ["08", "13"],
  "168": ["02", "23", "08", "13"],
  "228": ["27", "08", "13"],
  "172": ["02", "08", "13"],
};

async function main() {
  const jobByCode = new Map<string, string>();
  for (const j of JOBS) {
    const row = await prisma.job.upsert({
      where: { code: j.code },
      update: { title: j.title },
      create: j,
    });
    jobByCode.set(j.code, row.id);
  }

  const taskByCode = new Map<string, string>();
  for (const t of TASK_CODES) {
    const row = await prisma.taskCode.upsert({
      where: { code: t.code },
      update: { label: t.label },
      create: t,
    });
    taskByCode.set(t.code, row.id);
  }

  for (const [jobCode, taskCodes] of Object.entries(JOB_TASK_CODES)) {
    const jobId = jobByCode.get(jobCode)!;
    for (const taskCode of taskCodes) {
      const taskCodeId = taskByCode.get(taskCode)!;
      await prisma.jobTaskCode.upsert({
        where: { jobId_taskCodeId: { jobId, taskCodeId } },
        update: {},
        create: { jobId, taskCodeId },
      });
    }
  }

  console.log(`Seeded ${JOBS.length} jobs, ${TASK_CODES.length} task codes.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
