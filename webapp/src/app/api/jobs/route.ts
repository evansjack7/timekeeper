import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const jobs = await prisma.job.findMany({
    orderBy: { code: "asc" },
    include: { taskCodes: { include: { taskCode: true } } },
  });
  return NextResponse.json(jobs);
}

const createSchema = z.object({
  code: z.string().min(1).max(20),
  title: z.string().min(1).max(200),
});

export async function POST(req: NextRequest) {
  const body = createSchema.parse(await req.json());
  const job = await prisma.job.create({ data: body });
  return NextResponse.json(job, { status: 201 });
}
