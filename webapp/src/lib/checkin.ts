import { prisma } from "@/lib/prisma";

const SINGLETON_ID = "singleton";

// Default check-in cadence during a workday when nothing's been deferred.
const DEFAULT_INTERVAL_HOURS = Number(process.env.DEFAULT_CHECKIN_INTERVAL_HOURS ?? 3);
const WORKDAY_START_HOUR = Number(process.env.WORKDAY_START_HOUR ?? 8);
const WORKDAY_END_HOUR = Number(process.env.WORKDAY_END_HOUR ?? 18);

export async function getCheckInState() {
  return prisma.checkInState.upsert({
    where: { id: SINGLETON_ID },
    update: {},
    create: { id: SINGLETON_ID },
  });
}

function clampToWorkday(date: Date): Date {
  const d = new Date(date);
  if (d.getHours() >= WORKDAY_END_HOUR) {
    d.setDate(d.getDate() + 1);
    d.setHours(WORKDAY_START_HOUR, 0, 0, 0);
  } else if (d.getHours() < WORKDAY_START_HOUR) {
    d.setHours(WORKDAY_START_HOUR, 0, 0, 0);
  }
  return d;
}

export async function deferCheckIn(hours: number) {
  const next = clampToWorkday(new Date(Date.now() + hours * 60 * 60 * 1000));
  return prisma.checkInState.upsert({
    where: { id: SINGLETON_ID },
    update: { nextPromptAt: next, doneForDate: null },
    create: { id: SINGLETON_ID, nextPromptAt: next },
  });
}

export async function markDoneForToday() {
  // Next prompt should be tomorrow's workday start, not "current time + 1
  // day" (which would keep today's time-of-day, e.g. prompting at 4pm again).
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(WORKDAY_START_HOUR, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return prisma.checkInState.upsert({
    where: { id: SINGLETON_ID },
    update: { doneForDate: today, nextPromptAt: tomorrow },
    create: { id: SINGLETON_ID, doneForDate: today, nextPromptAt: tomorrow },
  });
}

// Called after a successful check-in prompt is sent, to schedule the next default one.
export async function scheduleNextDefault() {
  const next = clampToWorkday(new Date(Date.now() + DEFAULT_INTERVAL_HOURS * 60 * 60 * 1000));
  return prisma.checkInState.update({
    where: { id: SINGLETON_ID },
    data: { nextPromptAt: next, lastPromptAt: new Date() },
  });
}

export async function isDueNow(): Promise<boolean> {
  const state = await getCheckInState();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (state.doneForDate && state.doneForDate.getTime() === today.getTime()) return false;
  if (!state.nextPromptAt) return true;
  return state.nextPromptAt.getTime() <= Date.now();
}
