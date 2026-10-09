import { NextRequest, NextResponse } from "next/server";
import { isDueNow, scheduleNextDefault } from "@/lib/checkin";
import { sendPushToAll } from "@/lib/push";

// Hit by a scheduled cron (see vercel.json) every ~30-60 min during the
// workday. Only actually sends a notification when the check-in is due —
// "due" accounts for snooze/defer and "that's all for today", so most
// invocations are no-ops by design.
export async function GET(req: NextRequest) {
  return POST(req);
}

export async function POST(req: NextRequest) {
  // Vercel Cron automatically sends `Authorization: Bearer <CRON_SECRET>`
  // when CRON_SECRET is set as an env var — see README for setup.
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const due = await isDueNow();
  if (!due) {
    return NextResponse.json({ sent: false, reason: "not due" });
  }

  const { sent, total } = await sendPushToAll({
    title: "Time check-in",
    body: "What have you been up to? Tap to log it.",
    url: "/log",
  });
  await scheduleNextDefault();

  return NextResponse.json({ triggered: true, sent, total });
}
