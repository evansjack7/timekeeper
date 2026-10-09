import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  jobId: z.string(),
  taskCodeId: z.string(),
  workDate: z.string(), // "YYYY-MM-DD"
  hours: z.number().positive().max(24),
  note: z.string().max(100).optional(),
  source: z.enum(["manual", "suggested"]).default("manual"),
});

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const dateParam = searchParams.get("date");
  const date = dateParam ? new Date(dateParam) : new Date();
  date.setHours(0, 0, 0, 0);
  const nextDay = new Date(date);
  nextDay.setDate(nextDay.getDate() + 1);

  const entries = await prisma.timeEntry.findMany({
    where: { workDate: { gte: date, lt: nextDay } },
    include: { job: true, taskCode: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(entries);
}

export async function POST(req: NextRequest) {
  const body = createSchema.parse(await req.json());
  const entry = await prisma.timeEntry.create({
    data: {
      jobId: body.jobId,
      taskCodeId: body.taskCodeId,
      workDate: new Date(body.workDate),
      hours: body.hours,
      note: body.note,
      source: body.source,
    },
    include: { job: true, taskCode: true },
  });
  return NextResponse.json(entry, { status: 201 });
}
