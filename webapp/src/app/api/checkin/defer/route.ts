import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deferCheckIn } from "@/lib/checkin";

const schema = z.object({ hours: z.number().positive().max(24) });

export async function POST(req: NextRequest) {
  const { hours } = schema.parse(await req.json());
  const state = await deferCheckIn(hours);
  return NextResponse.json(state);
}
