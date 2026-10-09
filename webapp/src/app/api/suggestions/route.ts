import { NextRequest, NextResponse } from "next/server";
import { getSuggestionsForDate, isGoogleConfigured } from "@/lib/google";

export async function GET(req: NextRequest) {
  if (!isGoogleConfigured()) {
    return NextResponse.json({ configured: false, suggestions: [] });
  }
  const { searchParams } = new URL(req.url);
  const dateParam = searchParams.get("date");
  const date = dateParam ? new Date(dateParam) : new Date();
  const suggestions = await getSuggestionsForDate(date);
  return NextResponse.json({ configured: true, suggestions });
}
