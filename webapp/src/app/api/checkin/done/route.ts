import { NextResponse } from "next/server";
import { markDoneForToday } from "@/lib/checkin";

export async function POST() {
  const state = await markDoneForToday();
  return NextResponse.json(state);
}
