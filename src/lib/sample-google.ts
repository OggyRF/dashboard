import { addDays, dateFromKey } from "@/lib/dates";
import type { Ga4Report, Ga4Request } from "@/lib/google/api";

// Made-up but steady Google numbers for the preview site, which has no Google
// connection. The same property and day always give the same figures.

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Final mix, so neighbouring days do not get neighbouring values.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const EPOCH = dateFromKey("2025-01-01").getTime();

// Organic visits on one day: a size per property, slow growth, quieter
// weekends and some daily noise.
export function sampleOrganicSessions(property: string, day: string): number {
  const date = dateFromKey(day);
  const months = (date.getTime() - EPOCH) / (30.4 * 86_400_000);
  const base = 40 + hash(property) * 80;
  const weekend = [0, 6].includes(date.getUTCDay()) ? 0.7 : 1;
  return Math.max(1, Math.round(base * (1 + 0.025 * months) * weekend * (0.85 + hash(`${property}|${day}`) * 0.3)));
}

const CHANNELS: Record<string, number> = { "Organic Search": 0.55, Direct: 0.2, Referral: 0.1, "Organic Social": 0.09, "Paid Search": 0.06 };
const AI: Record<string, number> = { "chatgpt.com": 0.55, "perplexity.ai": 0.2, "gemini.google.com": 0.15, "copilot.microsoft.com": 0.1 };
export const SAMPLE_PAGES: Record<string, number> = { "/": 0.34, "/services": 0.22, "/blog/how-to-choose": 0.18, "/pricing": 0.14, "/contact": 0.12 };

const SPLITS: Record<string, Record<string, number>> = { sessionDefaultChannelGroup: CHANNELS, landingPage: SAMPLE_PAGES, sessionSource: AI };

function isoYearWeek(day: string): string {
  const d = dateFromKey(day);
  // The Thursday of a week decides which ISO year it belongs to.
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const week = Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}${String(week).padStart(2, "0")}`;
}

const TIME_KEYS: Record<string, (day: string) => string> = {
  date: (day) => day.replaceAll("-", ""),
  yearMonth: (day) => day.slice(0, 7).replace("-", ""),
  isoYearIsoWeek: isoYearWeek,
};

function metric(name: string, sessions: number): number {
  switch (name) {
    case "sessions":
      return Math.round(sessions);
    case "activeUsers":
      return Math.round(sessions * 0.82);
    case "newUsers":
      return Math.round(sessions * 0.63);
    case "engagedSessions":
      return Math.round(sessions * 0.61);
    case "engagementRate":
      return 0.61;
    case "keyEvents":
      return Math.round(sessions * 0.03);
    default:
      return 0;
  }
}

// Answers a GA4 report request in the shape Google uses.
export function sampleGa4Reports(property: string, requests: Ga4Request[]): Ga4Report[] {
  return requests.map((request) => {
    const field = (request.dimensionFilter as { filter?: { fieldName?: string } } | undefined)?.filter?.fieldName;
    const dimension = request.dimensions?.[0]?.name;
    const rows: NonNullable<Ga4Report["rows"]> = [];
    for (const range of request.dateRanges) {
      const totals = new Map<string, number>();
      const add = (key: string, value: number) => totals.set(key, (totals.get(key) ?? 0) + value);
      for (let day = range.startDate; day <= range.endDate; day = addDays(day, 1)) {
        const organic = sampleOrganicSessions(property, day);
        const sessions = field === "sessionSource" ? organic * 0.08 : field === "sessionDefaultChannelGroup" ? organic : organic / CHANNELS["Organic Search"]!;
        const split = dimension ? SPLITS[dimension] : undefined;
        if (split) for (const [key, share] of Object.entries(split)) add(key, sessions * share);
        else add(dimension ? TIME_KEYS[dimension]!(day) : "", sessions);
      }
      for (const [key, sessions] of totals) {
        rows.push({
          dimensionValues: [...(dimension ? [{ value: key }] : []), ...(request.dateRanges.length > 1 ? [{ value: range.name ?? "" }] : [])],
          metricValues: request.metrics.map((m) => ({ value: String(metric(m.name, sessions)) })),
        });
      }
    }
    return { rows };
  });
}

// A made-up SERP tab for the preview site: three checks a month for three months.
export function sampleSerpTab(name: string, today: string): (string | number)[][] {
  const dates: string[] = [];
  for (let back = 3 * 30; back >= 0; back -= 10) dates.push(addDays(today, -back));
  const serial = (day: string) => (dateFromKey(day).getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;
  const words = [name.toLowerCase(), "services near me", "best price online", "top rated company", "how to choose", "bulk orders"];
  return [
    ["Keyword", "Search volume", ...dates.map(serial)],
    ...words.map((word, w) => [
      word,
      Math.round(100 + hash(`${name}|${word}`) * 40) * 10,
      ...dates.map((day) => (w === 5 && hash(`${name}|${day}`) > 0.6 ? "NA" : 1 + Math.floor(hash(word) * 14 + hash(`${name}|${word}|${day}`) * 5))),
    ]),
  ];
}
