// Fill this in after deploying the Apps Script Web App:
// Apps Script project > Deploy > New deployment > Web app
// (Execute as: Me, Who has access: Anyone) > copy the /exec URL here.
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbybc1w1XJn6aMNykmgXYy5QY_D-dPi8qDVP9slqNk7y5FxVJRczq9XWRDhllC9rLFaY/exec";

async function apiGet(params) {
  const url = new URL(APPS_SCRIPT_URL);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

async function apiPost(action, params) {
  // Sent as form-urlencoded (not JSON) on purpose: Apps Script Web Apps
  // don't handle CORS preflight requests, so the request must stay a
  // "simple request" (no custom Content-Type/headers) to work cross-origin
  // from GitHub Pages.
  const body = new URLSearchParams({ action, ...params });
  const res = await fetch(APPS_SCRIPT_URL, { method: "POST", body });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}
