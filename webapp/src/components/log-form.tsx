"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type TaskCode = { id: string; code: string; label: string };
type Job = { id: string; code: string; title: string; taskCodes: { taskCode: TaskCode }[] };
type Suggestion = { source: "gmail" | "calendar"; text: string };

const NOTE_LIMIT = 100;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function taskOptionsFor(jobs: Job[], jobId: string): TaskCode[] {
  return jobs.find((j) => j.id === jobId)?.taskCodes.map((jt) => jt.taskCode) ?? [];
}

export function LogForm({ jobs }: { jobs: Job[] }) {
  const router = useRouter();
  const [jobId, setJobId] = useState(jobs[0]?.id ?? "");
  const [taskCodeId, setTaskCodeId] = useState(() => taskOptionsFor(jobs, jobs[0]?.id ?? "")[0]?.id ?? "");
  const [hours, setHours] = useState("");
  const [note, setNote] = useState("");
  const [workDate, setWorkDate] = useState(todayIso());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [suggestionsConfigured, setSuggestionsConfigured] = useState(true);

  const taskOptions = taskOptionsFor(jobs, jobId);

  // Changing jobs resets the task code directly in the handler (not via an
  // effect) since this is "adjusting state in response to a user action,"
  // not syncing with an external system.
  function selectJob(newJobId: string) {
    setJobId(newJobId);
    setTaskCodeId(taskOptionsFor(jobs, newJobId)[0]?.id ?? "");
  }

  useEffect(() => {
    fetch(`/api/suggestions?date=${workDate}`)
      .then((r) => r.json())
      .then((data) => {
        setSuggestionsConfigured(Boolean(data.configured));
        setSuggestions(data.suggestions ?? []);
      })
      .catch(() => setSuggestions([]));
  }, [workDate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const hoursNum = Number(hours);
    if (!jobId || !taskCodeId) {
      setError("Pick a job and task code.");
      return;
    }
    if (!hoursNum || hoursNum <= 0) {
      setError("Enter hours greater than 0.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, taskCodeId, workDate, hours: hoursNum, note: note || undefined }),
      });
      if (!res.ok) throw new Error("Failed to save entry");
      setHours("");
      setNote("");
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium mb-1" htmlFor="workDate">Date</label>
        <input
          id="workDate"
          type="date"
          value={workDate}
          onChange={(e) => setWorkDate(e.target.value)}
          className="w-full rounded border border-black/10 bg-transparent px-3 py-2 text-sm dark:border-white/10"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1" htmlFor="job">Grant / Job</label>
        <select
          id="job"
          value={jobId}
          onChange={(e) => selectJob(e.target.value)}
          className="w-full rounded border border-black/10 bg-transparent px-3 py-2 text-sm dark:border-white/10"
        >
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.code} &mdash; {j.title}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium mb-1" htmlFor="taskCode">Task code</label>
        <select
          id="taskCode"
          value={taskCodeId}
          onChange={(e) => setTaskCodeId(e.target.value)}
          className="w-full rounded border border-black/10 bg-transparent px-3 py-2 text-sm dark:border-white/10"
        >
          {taskOptions.map((t) => (
            <option key={t.id} value={t.id}>
              {t.code} &mdash; {t.label}
            </option>
          ))}
        </select>
        {taskOptions.length === 0 && (
          <p className="mt-1 text-xs text-amber-600">
            This job has no task codes yet &mdash; add one in Settings.
          </p>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium mb-1" htmlFor="hours">Hours</label>
        <input
          id="hours"
          type="number"
          step="0.25"
          min="0"
          max="24"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          placeholder="e.g. 1.5"
          className="w-full rounded border border-black/10 bg-transparent px-3 py-2 text-sm dark:border-white/10"
        />
      </div>

      <div>
        <div className="flex items-center justify-between">
          <label className="block text-sm font-medium mb-1" htmlFor="note">Note</label>
          <span className={`text-xs ${note.length > NOTE_LIMIT ? "text-red-500" : "opacity-50"}`}>
            {note.length}/{NOTE_LIMIT}
          </span>
        </div>
        <textarea
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, NOTE_LIMIT))}
          rows={2}
          placeholder="What did you do? (kept short on purpose)"
          className="w-full rounded border border-black/10 bg-transparent px-3 py-2 text-sm dark:border-white/10"
        />
      </div>

      {suggestions.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium opacity-70">
            From today&apos;s {suggestionsConfigured ? "calendar/email" : ""} &mdash; tap to use as the note:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.slice(0, 8).map((s, i) => (
              <button
                type="button"
                key={i}
                onClick={() => setNote(s.text.slice(0, NOTE_LIMIT))}
                className="rounded-full border border-black/10 px-2.5 py-1 text-xs hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5"
                title={s.source}
              >
                {s.text.length > 40 ? s.text.slice(0, 40) + "…" : s.text}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {submitting ? "Saving…" : "Save entry"}
      </button>
    </form>
  );
}
