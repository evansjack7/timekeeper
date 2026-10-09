import { NextResponse } from "next/server";
import { getCheckInState } from "@/lib/checkin";

export async function GET() {
  const state = await getCheckInState();
  return NextResponse.json(state);
}
