"use client";

import { usePushSubscription } from "@/lib/use-push-subscription";

export function PushOptIn() {
  const { status, subscribe, unsubscribe } = usePushSubscription();

  if (status === "checking") return null;

  if (status === "unsupported") {
    return (
      <p className="text-sm opacity-70">
        Push notifications aren&apos;t supported in this browser. On Android, install this page
        (browser menu &rarr; &quot;Add to Home screen&quot;) and open it from there first.
      </p>
    );
  }

  if (status === "subscribed") {
    return (
      <div className="flex items-center justify-between rounded-lg border border-black/10 p-3 text-sm dark:border-white/10">
        <span>Check-in push notifications are on.</span>
        <button onClick={unsubscribe} className="text-red-500 hover:underline">
          Turn off
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between rounded-lg border border-black/10 p-3 text-sm dark:border-white/10">
      <span>Get push notifications when it&apos;s time to check in.</span>
      <button onClick={subscribe} className="rounded bg-blue-600 px-3 py-1 text-white hover:bg-blue-700">
        Enable
      </button>
    </div>
  );
}
