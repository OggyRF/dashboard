import type { GscDimension } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { can } from "@/lib/auth/permissions";
import { addDays, dateFromKey, istDateKey, shiftMonth } from "@/lib/dates";
import { isPreview } from "@/lib/environment";
import { forbidden, invalid } from "@/lib/errors";
import { SAMPLE_PAGES, hash, sampleOrganicSessions } from "@/lib/sample-google";
import type { SessionUser } from "@/services/auth";
import { createClient, logActivity } from "@/services/clients";
import { SHEET_EVENT } from "@/services/rankings";
import { addActivity } from "@/services/offpage";
import { createTask } from "@/services/tasks";

// Fills the preview site with made-up clients and Google numbers, so changes
// can be looked at from every role. Refuses to run anywhere else.

const MONTHS = 16;

// The last client has only a strategist, so other roles show the difference.
const CLIENTS = [
  { name: "Sample Print Shop", website: "https://sample-print.example", type: "SEO", industry: "Printing", location: "Dubai", ga4: "properties/900000001", topic: "printing", wholeTeam: true },
  { name: "Sample Institute", website: "https://sample-institute.example", type: "BOTH", industry: "Education", location: "Mumbai", ga4: "properties/900000002", topic: "courses", wholeTeam: true },
  { name: "Sample Dental Clinic", website: "https://sample-dental.example", type: "GMB", industry: "Healthcare", location: "Pune", ga4: "properties/900000003", topic: "dentist", wholeTeam: false },
] as const;
type Sample = (typeof CLIENTS)[number];

const queriesFor = (c: Sample): [string, number, number][] => {
  const place = c.location.toLowerCase();
  // Search, share of clicks, usual position.
  return [
    [c.name.toLowerCase(), 0.28, 1.2],
    [`${c.topic} in ${place}`, 0.2, 4.1],
    [`best ${c.topic} ${place}`, 0.16, 6.3],
    [`${c.topic} near me`, 0.13, 8.4],
    [`${c.topic} price`, 0.1, 9.7],
    [`${c.topic} online`, 0.07, 12.5],
    [`how to choose ${c.topic}`, 0.06, 14.2],
  ];
};

function googleRows(c: Sample, sourceId: string, today: string) {
  const daily: { dataSourceId: string; date: Date; clicks: number; impressions: number; position: number }[] = [];
  const byMonth = new Map<string, { clicks: number; impressions: number }>();
  // Search Console runs about two days behind.
  const end = addDays(today, -2);
  for (let day = `${shiftMonth(today.slice(0, 7), -(MONTHS - 1))}-01`; day <= end; day = addDays(day, 1)) {
    // One sample client falls in the last 30 days, so the dip alerts can be tried.
    const fall = c.name === "Sample Institute" && day > addDays(end, -30) ? 0.65 : 1;
    const clicks = Math.round(sampleOrganicSessions(c.ga4, day) * 0.9 * fall);
    const impressions = Math.round(clicks * (32 + hash(`${c.ga4}|i|${day}`) * 12));
    daily.push({ dataSourceId: sourceId, date: dateFromKey(day), clicks, impressions, position: 9 + hash(`${c.ga4}|p|${day}`) * 3 });
    const m = byMonth.get(day.slice(0, 7)) ?? { clicks: 0, impressions: 0 };
    byMonth.set(day.slice(0, 7), { clicks: m.clicks + clicks, impressions: m.impressions + impressions });
  }
  const rows: { dataSourceId: string; month: string; dimension: GscDimension; key1: string; key2: string; clicks: number; impressions: number; position: number }[] = [];
  for (const [month, total] of byMonth) {
    const add = (dimension: GscDimension, key1: string, key2: string, share: number, position: number) => {
      const wobble = 0.85 + hash(`${c.ga4}|${month}|${key1}|${key2}`) * 0.3;
      rows.push({ dataSourceId: sourceId, month, dimension, key1, key2, clicks: Math.round(total.clicks * share * wobble), impressions: Math.round(total.impressions * share * wobble), position: position * wobble });
    };
    for (const [query, share, position] of queriesFor(c)) {
      add("QUERY", query, "", share, position);
      add("QUERY_PAGE", query, `${c.website}/`, share * 0.6, position);
      add("QUERY_PAGE", query, `${c.website}/services`, share * 0.4, position);
    }
    for (const [page, share] of Object.entries(SAMPLE_PAGES)) add("PAGE", `${c.website}${page}`, "", share, 9);
    for (const [device, share] of [["MOBILE", 0.66], ["DESKTOP", 0.31], ["TABLET", 0.03]] as const) add("DEVICE", device, "", share, 10);
    for (const [country, share] of [["ind", 0.7], ["are", 0.2], ["usa", 0.1]] as const) add("COUNTRY", country, "", share, 10);
  }
  return { daily, rows };
}

async function firstActive(role: SessionUser["role"]) {
  return (await db.user.findFirst({ where: { role, status: "ACTIVE" }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id;
}

// Safe to run again: clients that exist are kept and their numbers brought up
// to today. Work on them (tasks, checklists, chat) is never touched.
export async function fillSampleData(actor: SessionUser, ip: string | null, now = new Date()) {
  if (!can(actor.role, "settings.manage")) throw forbidden();
  if (!isPreview()) throw invalid("Sample data can only be added on the preview site.");
  const today = istDateKey(now);
  const [strategy, execution, offpage] = await Promise.all([firstActive("STRATEGY"), firstActive("EXECUTION"), firstActive("OFFPAGE")]);
  let added = 0;

  for (const c of CLIENTS) {
    let client = await db.client.findFirst({ where: { website: c.website }, select: { id: true } });
    if (!client) {
      const team = c.wholeTeam ? { executionOwnerId: execution, offpageOwnerId: offpage } : {};
      client = await createClient(actor, { name: c.name, website: c.website, type: c.type, industry: c.industry, location: c.location, goals: "Sample client for testing.", strategicOwnerId: strategy, ...team }, ip);
      added++;
      if (c.wholeTeam) {
        for (const [name, monthlyQty] of [["Guest Posting", 8], ["Social Bookmarking", 16]] as const) {
          await addActivity(actor, client.id, { name, monthlyQty, assigneeId: offpage, reviewerId: execution, applyNow: true }, ip, now);
        }
        await createTask(actor, { clientId: client.id, title: "Rewrite the services page titles", category: "CONTENT", priority: "HIGH", assigneeId: execution, followUpId: strategy, dueDate: addDays(today, 3) }, ip);
      }
    }
    const clientId = client.id;
    await db.$transaction(
      async (tx) => {
        const synced = { recentSyncedOn: dateFromKey(today), backfillMonth: null, lastSyncAt: now, lastError: null };
        const gscId = `sc-domain:${new URL(c.website).hostname}`;
        const gsc = await tx.clientDataSource.upsert({
          where: { clientId_kind: { clientId, kind: "GSC" } },
          create: { clientId, kind: "GSC", externalId: gscId, createdById: actor.id, ...synced },
          update: { externalId: gscId, ...synced },
        });
        await tx.clientDataSource.upsert({
          where: { clientId_kind: { clientId, kind: "GA4" } },
          create: { clientId, kind: "GA4", externalId: c.ga4, createdById: actor.id },
          update: { externalId: c.ga4, lastError: null },
        });
        const { daily, rows } = googleRows(c, gsc.id, today);
        await tx.gscDailyTotal.deleteMany({ where: { dataSourceId: gsc.id } });
        await tx.gscRow.deleteMany({ where: { dataSourceId: gsc.id } });
        await tx.gscDailyTotal.createMany({ data: daily });
        await tx.gscRow.createMany({ data: rows });

        const sheet = `https://docs.google.com/spreadsheets/d/sample-sheet-${c.ga4.slice(-12)}/edit#gid=0`;
        if (!(await tx.activityEvent.findFirst({ where: { clientId, type: SHEET_EVENT }, select: { id: true } }))) {
          await logActivity(tx, clientId, actor.id, SHEET_EVENT, "Rankings sheet linked (sample)", sheet);
        }
        const size = hash(c.ga4);
        await tx.websiteMetric.createMany({
          data: Array.from({ length: 12 }, (_, i) => {
            const age = 11 - i;
            return {
              clientId,
              month: shiftMonth(today.slice(0, 7), -age),
              da: 14 + Math.round(size * 8) + Math.floor(i / 3),
              pa: 24 + Math.round(size * 8) + Math.floor(i / 2),
              spamScore: 1 + (i % 3),
              backlinks: 900 + Math.round(size * 900) + i * 70,
              refDomains: 120 + Math.round(size * 100) + i * 9,
              mobileSpeed: 45 + i * 2,
              desktopSpeed: 68 + i * 2,
              checkedAt: now,
            };
          }),
          skipDuplicates: true,
        });
        await writeAudit(tx, { actorId: actor.id, action: "sample.fill", entityType: "Client", entityId: clientId, after: { name: c.name }, ip });
      },
      { timeout: 60_000 },
    );
  }
  return { added, total: CLIENTS.length };
}
