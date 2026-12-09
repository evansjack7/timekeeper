// Minimal service worker: exists only so Chrome considers this PWA
// installable (it requires a registered fetch handler). No caching —
// this app always wants live data from the Apps Script backend, and
// check-in reminders arrive via Google Chat, not Web Push, so there's
// nothing else for this worker to do.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  event.respondWith(fetch(event.request));
});
