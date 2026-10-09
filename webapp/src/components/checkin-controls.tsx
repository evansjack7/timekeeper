"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const SNOOZE_OPTIONS = [1, 2, 3, 4];

export function CheckInControls() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function defer(hours: number) {
    setBusy(true);
    try {
      await fetch("/api/checkin/defer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hours }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function doneForToday() {
    setBusy(true);
    try {
      await fetch("/api/checkin/done", { method: "POST" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm opacity-70">Not ready to log right now?</p>
      <div className="flex flex-wrap gap-2">
        {SNOOZE_OPTIONS.map((h) => (
          <button
            key={h}
            disabled={busy}
            onClick={() => defer(h)}
            className="rounded border border-black/10 px-3 py-1.5 text-sm hover:bg-black/5 disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5"
          >
            Check back in {h}h
          </button>
        ))}
        <button
          disabled={busy}
          onClick={doneForToday}
          className="rounded border border-black/10 px-3 py-1.5 text-sm hover:bg-black/5 disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5"
        >
          That&apos;s all for today
        </button>
      </div>
    </div>
  );
}
