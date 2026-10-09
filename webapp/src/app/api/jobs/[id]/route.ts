import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = updateSchema.parse(await req.json());
  const job = await prisma.job.update({ where: { id }, data: body });
  return NextResponse.json(job);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Soft-delete by deactivating rather than hard-deleting, so historical
  // TimeEntry rows (which reference this job) still resolve in old reports.
  const job = await prisma.job.update({ where: { id }, data: { active: false } });
  return NextResponse.json(job);
}
