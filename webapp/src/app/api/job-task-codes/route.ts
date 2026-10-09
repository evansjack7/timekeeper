import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
  jobId: z.string(),
  taskCodeId: z.string(),
});

// Links a task code to a job (the "which codes does this grant allow" mapping).
export async function POST(req: NextRequest) {
  const body = createSchema.parse(await req.json());
  const link = await prisma.jobTaskCode.upsert({
    where: { jobId_taskCodeId: { jobId: body.jobId, taskCodeId: body.taskCodeId } },
    update: {},
    create: body,
  });
  return NextResponse.json(link, { status: 201 });
}

const deleteSchema = z.object({
  jobId: z.string(),
  taskCodeId: z.string(),
});

export async function DELETE(req: NextRequest) {
  const body = deleteSchema.parse(await req.json());
  await prisma.jobTaskCode.delete({
    where: { jobId_taskCodeId: { jobId: body.jobId, taskCodeId: body.taskCodeId } },
  });
  return NextResponse.json({ ok: true });
}
