import { NextRequest, NextResponse } from "next/server";
import { buildReport, toCsv } from "@/lib/report";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const startParam = searchParams.get("start");
  const endParam = searchParams.get("end");
  const format = searchParams.get("format");

  if (!startParam || !endParam) {
    return NextResponse.json({ error: "start and end query params required (YYYY-MM-DD)" }, { status: 400 });
  }

  const start = new Date(startParam);
  start.setHours(0, 0, 0, 0);
  const end = new Date(endParam);
  end.setHours(23, 59, 59, 999);

  const rows = await buildReport(start, end);

  if (format === "csv") {
    return new NextResponse(toCsv(rows), {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="report-${startParam}-to-${endParam}.csv"`,
      },
    });
  }

  return NextResponse.json({ start: startParam, end: endParam, rows });
}
