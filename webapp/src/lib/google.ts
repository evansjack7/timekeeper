import { google } from "googleapis";

// Uses a one-time-obtained refresh token (see README: "Google OAuth setup")
// rather than this session's own Gmail/Calendar connector — the deployed app
// needs its own long-lived credentials, independent of any Claude session.
function getOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) return null;

  const client = new google.auth.OAuth2(clientId, clientSecret);
  client.setCredentials({ refresh_token: refreshToken });
  return client;
}

export function isGoogleConfigured(): boolean {
  return getOAuthClient() !== null;
}

export type Suggestion = { source: "gmail" | "calendar"; text: string };

// Pulls a day's calendar event titles and email subjects as candidate
// "what were you doing" suggestions. Best-effort: returns [] rather than
// throwing if Google isn't configured or a call fails, since suggestions
// are a convenience, not required for logging time.
export async function getSuggestionsForDate(date: Date): Promise<Suggestion[]> {
  const auth = getOAuthClient();
  if (!auth) return [];

  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);

  const suggestions: Suggestion[] = [];

  try {
    const calendar = google.calendar({ version: "v3", auth });
    const res = await calendar.events.list({
      calendarId: "primary",
      timeMin: dayStart.toISOString(),
      timeMax: dayEnd.toISOString(),
      singleEvents: true,
      orderBy: "startTime",
    });
    for (const event of res.data.items ?? []) {
      if (event.summary) suggestions.push({ source: "calendar", text: event.summary });
    }
  } catch (err) {
    console.error("Calendar suggestion fetch failed", err);
  }

  try {
    const gmail = google.gmail({ version: "v1", auth });
    const dateStr = dayStart.toISOString().slice(0, 10).replace(/-/g, "/");
    const nextDateStr = dayEnd.toISOString().slice(0, 10).replace(/-/g, "/");
    const res = await gmail.users.messages.list({
      userId: "me",
      q: `after:${dateStr} before:${nextDateStr} -category:promotions -category:social`,
      maxResults: 15,
    });
    for (const msg of res.data.messages ?? []) {
      const detail = await gmail.users.messages.get({
        userId: "me",
        id: msg.id!,
        format: "metadata",
        metadataHeaders: ["Subject"],
      });
      const subject = detail.data.payload?.headers?.find((h) => h.name === "Subject")?.value;
      if (subject) suggestions.push({ source: "gmail", text: subject });
    }
  } catch (err) {
    console.error("Gmail suggestion fetch failed", err);
  }

  return suggestions;
}
