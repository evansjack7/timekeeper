"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type TaskCode = { id: string; code: string; label: string; active: boolean };
type Job = {
  id: string;
  code: string;
  title: string;
  active: boolean;
  taskCodes: { taskCode: TaskCode }[];
};

export function SettingsManager({ jobs, taskCodes }: { jobs: Job[]; taskCodes: TaskCode[] }) {
  const router = useRouter();
  const [newJobCode, setNewJobCode] = useState("");
  const [newJobTitle, setNewJobTitle] = useState("");
  const [newTaskCode, setNewTaskCode] = useState("");
  const [newTaskLabel, setNewTaskLabel] = useState("");
  const [busy, setBusy] = useState(false);

  async function addJob(e: React.FormEvent) {
    e.preventDefault();
    if (!newJobCode || !newJobTitle) return;
    setBusy(true);
    try {
      await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: newJobCode, title: newJobTitle }),
      });
      setNewJobCode("");
      setNewJobTitle("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function addTaskCode(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskCode || !newTaskLabel) return;
    setBusy(true);
    try {
      await fetch("/api/task-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: newTaskCode, label: newTaskLabel }),
      });
      setNewTaskCode("");
      setNewTaskLabel("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleMapping(jobId: string, taskCodeId: string, linked: boolean) {
    setBusy(true);
    try {
      await fetch("/api/job-task-codes", {
        method: linked ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, taskCodeId }),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function deactivateJob(jobId: string) {
    setBusy(true);
    try {
      await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function deactivateTaskCode(taskCodeId: string) {
    setBusy(true);
    try {
      await fetch(`/api/task-codes/${taskCodeId}`, { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Job / task code mapping</h2>
        <p className="text-sm opacity-70">
          Check which task codes are valid under each job. The same task code can apply to several jobs.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/10">
                <th className="py-2 pr-2 text-left">Job</th>
                {taskCodes.map((t) => (
                  <th key={t.id} className="px-2 py-2 text-center" title={t.label}>
                    {t.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const linkedIds = new Set(job.taskCodes.map((jt) => jt.taskCode.id));
                return (
                  <tr key={job.id} className="border-b border-black/5 dark:border-white/5">
                    <td className="py-2 pr-2 whitespace-nowrap">
                      {job.code} {job.title}
                      {!job.active && <span className="ml-1 text-xs opacity-50">(inactive)</span>}
                    </td>
                    {taskCodes.map((t) => {
                      const linked = linkedIds.has(t.id);
                      return (
                        <td key={t.id} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={linked}
                            disabled={busy}
                            onChange={() => toggleMapping(job.id, t.id, linked)}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Jobs / grants</h2>
        <ul className="space-y-1 text-sm">
          {jobs.map((j) => (
            <li key={j.id} className="flex items-center justify-between">
              <span>{j.code} &mdash; {j.title}{!j.active && " (inactive)"}</span>
              {j.active && (
                <button onClick={() => deactivateJob(j.id)} className="text-xs text-red-500 hover:underline">
                  Deactivate
                </button>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={addJob} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs opacity-70">Code</label>
            <input value={newJobCode} onChange={(e) => setNewJobCode(e.target.value)} className="w-24 rounded border border-black/10 bg-transparent px-2 py-1 text-sm dark:border-white/10" placeholder="e.g. 172" />
          </div>
          <div className="flex-1">
            <label className="block text-xs opacity-70">Title</label>
            <input value={newJobTitle} onChange={(e) => setNewJobTitle(e.target.value)} className="w-full rounded border border-black/10 bg-transparent px-2 py-1 text-sm dark:border-white/10" placeholder="e.g. Statewide TA" />
          </div>
          <button disabled={busy} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50">
            Add job
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Task codes</h2>
        <ul className="space-y-1 text-sm">
          {taskCodes.map((t) => (
            <li key={t.id} className="flex items-center justify-between">
              <span>{t.code} &mdash; {t.label}{!t.active && " (inactive)"}</span>
              {t.active && (
                <button onClick={() => deactivateTaskCode(t.id)} className="text-xs text-red-500 hover:underline">
                  Deactivate
                </button>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={addTaskCode} className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs opacity-70">Code</label>
            <input value={newTaskCode} onChange={(e) => setNewTaskCode(e.target.value)} className="w-24 rounded border border-black/10 bg-transparent px-2 py-1 text-sm dark:border-white/10" placeholder="e.g. 34" />
          </div>
          <div className="flex-1">
            <label className="block text-xs opacity-70">Label</label>
            <input value={newTaskLabel} onChange={(e) => setNewTaskLabel(e.target.value)} className="w-full rounded border border-black/10 bg-transparent px-2 py-1 text-sm dark:border-white/10" placeholder="e.g. Coordinating Learning Network" />
          </div>
          <button disabled={busy} className="rounded bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-50">
            Add task code
          </button>
        </form>
      </section>
    </div>
  );
}
