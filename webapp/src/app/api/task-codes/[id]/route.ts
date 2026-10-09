import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  label: z.string().min(1).max(200).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = updateSchema.parse(await req.json());
  const taskCode = await prisma.taskCode.update({ where: { id }, data: body });
  return NextResponse.json(taskCode);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const taskCode = await prisma.taskCode.update({ where: { id }, data: { active: false } });
  return NextResponse.json(taskCode);
}
