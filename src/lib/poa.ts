// Pure rules for the plan of action: services, months, dates and the
// suggestions drawn from Search Console and Analytics data.
import type { ClientType } from "@/generated/prisma/enums";
import { shiftMonth } from "@/lib/dates";

export const SERVICES = ["SEO", "AEO GEO", "GMB"] as const;
export type Service = (typeof SERVICES)[number];
const WEB = ["On-page", "Off-page", "Technical", "Content"];
export const TYPES: Record<Service, string[]> = {
  SEO: WEB,
  "AEO GEO": WEB,
  GMB: ["Listing optimisation", "Posting", "Reviews", "Off-page"],
};
const ORDER = ["On-page", "Content", "Off-page", "Technical", "Listing optimisation", "Posting", "Reviews"];

export function servicesOf(type: ClientType, aeoGeo: boolean): Service[] {
  return SERVICES.filter((s) => (s === "SEO" ? type !== "GMB" : s === "GMB" ? type !== "SEO" : aeoGeo));
}

export const sectionsFor = (services: Service[]) => ORDER.filter((s) => services.some((v) => TYPES[v].includes(s)));

// From the 25th the team is already planning the next month.
export const defaultMonth = (today: string) => (Number(today.slice(8)) >= 25 ? shiftMonth(today.slice(0, 7), 1) : today.slice(0, 7));
export const defaultDue = (month: string) => `${month}-07`;

// "7th Jan"
export function shortDay(day: string) {
  const n = Number(day.slice(8));
  const end = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${n}${end} ${new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}`;
}

export type Suggestion = { key: string; tag: "Traffic" | "Keywords" | "Opportunity" | "AEO / GEO"; title: string; figures: string; section: string; service: Service; task: string; source: "Search Console" | "Analytics" | "Rankings" };

export type SearchRow = { month: string; dimension: "QUERY" | "PAGE" | "QUERY_PAGE"; key1: string; key2: string; clicks: number; impressions: number; position: number };

const n = (v: number) => Math.round(v).toLocaleString("en-IN");
const path = (url: string) => {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
};
const isBlog = (p: string) => /blog|article|news/i.test(p);
const QUESTION = /^(how|what|when|why|who|which|where|can|is|are|does|do)\b/i;
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });

// "months" are full months, newest first: the last one, the one before, and one more.
export function searchSuggestions(rows: SearchRow[], months: [string, string, string], totals: { impressions: number; before: number }): Suggestion[] {
  const [now, before, older] = months;
  const out: Suggestion[] = [];
  const add = (s: Omit<Suggestion, "source" | "service"> & { service?: Service }) => out.push({ service: "SEO", source: "Search Console", ...s });
  const span = `${monthName(before)} to ${monthName(now)}`;

  if (totals.before > 0 && totals.impressions < totals.before * 0.9) {
    add({ key: "site:impressions", tag: "Traffic", title: "Impressions down on the site", figures: `${n(totals.before)} to ${n(totals.impressions)} (${span})`, section: "Technical", task: "Check why impressions fell and fix the affected pages" });
  }

  const by = (dimension: SearchRow["dimension"], month: string) => new Map(rows.filter((r) => r.dimension === dimension && r.month === month).map((r) => [r.key1, r]));
  const pages = by("PAGE", now);
  const lost = [...by("PAGE", before).values()]
    .map((was) => ({ was, is: pages.get(was.key1)?.clicks ?? 0 }))
    .filter((x) => x.was.clicks >= 5 && x.is <= x.was.clicks * 0.7)
    .sort((a, b) => b.was.clicks - b.is - (a.was.clicks - a.is))
    .slice(0, 5);
  for (const { was, is } of lost) {
    const p = path(was.key1);
    add({
      key: `page:${p}`,
      tag: "Traffic",
      title: is === 0 ? `Page stopped getting clicks: ${p}` : `${isBlog(p) ? "Blog" : "Page"} lost clicks: ${p}`,
      figures: `${n(was.clicks)} to ${n(is)} clicks (${span})`,
      section: is === 0 ? "Technical" : isBlog(p) ? "Content" : "On-page",
      task: is === 0 ? `Check ${p} is live and indexed` : `Refresh ${p}`,
    });
  }

  const q = [by("QUERY", now), by("QUERY", before), by("QUERY", older)] as const;
  const current = [...q[0].values()].sort((a, b) => b.impressions - a.impressions);
  const used = new Set<string>();
  const take = (list: SearchRow[], count: number, make: (r: SearchRow) => Parameters<typeof add>[0]) => {
    for (const r of list.filter((x) => !used.has(x.key1)).slice(0, count)) {
      used.add(r.key1);
      add(make(r));
    }
  };

  const falling = current.filter((r) => {
    const b = q[1].get(r.key1);
    const o = q[2].get(r.key1);
    return r.impressions >= 30 && b && o && r.position >= b.position + 1 && b.position >= o.position + 1;
  });
  take(falling, 3, (r) => ({ key: `falling:${r.key1}`, tag: "Keywords", title: `Falling 3 months in a row: ${r.key1}`, figures: `Average position ${q[2].get(r.key1)!.position.toFixed(0)}, ${q[1].get(r.key1)!.position.toFixed(0)}, ${r.position.toFixed(0)}`, section: "Content", task: `Strengthen the page for '${r.key1}'` }));

  for (const r of current.filter((x) => QUESTION.test(x.key1) && x.impressions >= 10).slice(0, 3)) {
    used.add(r.key1);
    const landing = rows.filter((x) => x.dimension === "QUERY_PAGE" && x.month === now && x.key1 === r.key1).sort((a, b) => b.impressions - a.impressions)[0];
    const home = !landing || path(landing.key2) === "/";
    add({ key: `question:${r.key1}`, tag: "AEO / GEO", service: "AEO GEO", title: `Question searched: ${r.key1}`, figures: `${n(r.impressions)} impressions, ${home ? "no matching page found" : `lands on ${path(landing.key2)}`}`, section: "Content", task: home ? `Write a blog: ${r.key1}` : `Answer '${r.key1}' clearly on ${path(landing.key2)}` });
  }

  take(current.filter((r) => r.position > 7.5 && r.position <= 20 && r.impressions >= 50), 3, (r) => ({ key: `near:${r.key1}`, tag: "Opportunity", title: `Close to page one: ${r.key1}`, figures: `Position ${r.position.toFixed(0)}, ${n(r.impressions)} impressions, ${n(r.clicks)} clicks`, section: "On-page", task: `Improve the page for '${r.key1}'` }));
  take(current.filter((r) => r.position <= 7.5 && r.impressions >= 200 && r.clicks < r.impressions * 0.01), 3, (r) => ({ key: `ctr:${r.key1}`, tag: "Opportunity", title: `Seen often, clicked rarely: ${r.key1}`, figures: `${n(r.impressions)} impressions, ${((r.clicks / r.impressions) * 100).toFixed(1)}% click rate`, section: "On-page", task: `Rewrite the title and description for '${r.key1}'` }));
  if (q[1].size) take(current.filter((r) => !q[1].has(r.key1) && !q[2].has(r.key1) && r.impressions >= 30), 3, (r) => ({ key: `new:${r.key1}`, tag: "Opportunity", title: `New search appeared: ${r.key1}`, figures: `First seen in ${monthName(now)}, ${n(r.impressions)} impressions`, section: "Content", task: `Plan content for '${r.key1}'` }));

  const pairs = new Map<string, SearchRow[]>();
  for (const r of rows) if (r.dimension === "QUERY_PAGE" && r.month === now && r.impressions >= 30) pairs.set(r.key1, [...(pairs.get(r.key1) ?? []), r]);
  const competing = [...pairs].filter(([, list]) => list.length > 1).sort((a, b) => sum(b[1]) - sum(a[1])).slice(0, 2);
  for (const [query, list] of competing) {
    add({ key: `compete:${query}`, tag: "Keywords", title: `Two pages compete for: ${query}`, figures: `${list.slice(0, 2).map((r) => path(r.key2)).join(" and ")} both rank`, section: "On-page", task: `Make one page the main page for '${query}'` });
  }
  return out;
}
const sum = (list: SearchRow[]) => list.reduce((t, r) => t + r.impressions, 0);

export type Visits = Map<string, number>;

export function analyticsSuggestions(organic: { now: Visits; before: Visits }, ai: Visits, month: string): Suggestion[] {
  const out: Suggestion[] = [];
  const lost = [...organic.before]
    .map(([p, was]) => ({ p, was, is: organic.now.get(p) ?? 0 }))
    .filter((x) => x.p.startsWith("/") && x.was >= 10 && x.is <= x.was * 0.7)
    .sort((a, b) => b.was - b.is - (a.was - a.is))
    .slice(0, 5);
  for (const { p, was, is } of lost) {
    out.push({ key: `visits:${p}`, tag: "Traffic", title: `${isBlog(p) ? "Blog" : "Page"} lost visitors: ${p}`, figures: `${n(was)} to ${n(is)} organic sessions, month on month`, section: isBlog(p) ? "Content" : "On-page", service: "SEO", task: `Refresh ${p} content`, source: "Analytics" });
  }
  for (const [p, visits] of [...ai].filter(([p, v]) => p.startsWith("/") && v >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3)) {
    out.push({ key: `ai:${p}`, tag: "AEO / GEO", title: `AI assistants send visitors to ${p}`, figures: `${n(visits)} sessions from AI tools in ${monthName(month)}`, section: "On-page", service: "AEO GEO", task: `Add short answers and FAQs on ${p}`, source: "Analytics" });
  }
  return out;
}
