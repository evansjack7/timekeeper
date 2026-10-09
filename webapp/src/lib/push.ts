import webpush from "web-push";
import { prisma } from "@/lib/prisma";

let configured = false;
function ensureConfigured() {
  if (configured) return;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    throw new Error("VAPID keys not configured — run `npm run vapid:generate` and set env vars.");
  }
  webpush.setVapidDetails(
    process.env.VAPID_CONTACT_EMAIL ?? "mailto:admin@example.com",
    publicKey,
    privateKey
  );
  configured = true;
}

export async function sendPushToAll(payload: { title: string; body: string; url?: string }) {
  ensureConfigured();
  const subs = await prisma.pushSubscription.findMany();
  const results = await Promise.allSettled(
    subs.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload)
      )
    )
  );

  // A 404/410 means the subscription is gone (uninstalled, expired) — clean it up.
  await Promise.all(
    results.map(async (r, i) => {
      if (r.status === "rejected") {
        const statusCode = (r.reason as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: subs[i].id } }).catch(() => {});
        }
      }
    })
  );

  return { sent: results.filter((r) => r.status === "fulfilled").length, total: subs.length };
}
