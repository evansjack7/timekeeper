import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const taskCodes = await prisma.taskCode.findMany({ orderBy: { code: "asc" } });
  return NextResponse.json(taskCodes);
}

const createSchema = z.object({
  code: z.string().min(1).max(20),
  label: z.string().min(1).max(200),
});

export async function POST(req: NextRequest) {
  const body = createSchema.parse(await req.json());
  const taskCode = await prisma.taskCode.create({ data: body });
  return NextResponse.json(taskCode, { status: 201 });
}
