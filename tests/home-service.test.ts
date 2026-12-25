import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addDays, dateFromKey, istDateKey } from "@/lib/dates";
import { createClient } from "@/services/clients";
import { answerMeet, clientAction, clientBoxes, clientGaBox, upcomingMeets } from "@/services/home";
import { asSessionUser, makeUser, resetDatabase } from "./helpers";

beforeEach(resetDatabase);
afterAll(() => db.$disconnect());

async function person(role: "OWNER" | "STRATEGY" | "EXECUTION" | "OFFPAGE", name: string) {
  return asSessionUser((await makeUser({ role, name })).user);
}

async function setup() {
  const owner = await person("OWNER", "Olive");
  const strategist = await person("STRATEGY", "Sam");
  const other = await person("STRATEGY", "Ash");
  const manager = await person("EXECUTION", "Sol");
  const offpage = await person("OFFPAGE", "Mo");
  const client = await createClient(owner, { name: "Ayushya", type: "SEO", strategicOwnerId: strategist.id, executionOwnerId: manager.id, offpageOwnerId: offpage.id }, null);
  const source = await db.clientDataSource.create({ data: { clientId: client.id, kind: "GSC", externalId: "sc-domain:example.com" } });
  const end = addDays(istDateKey(new Date()), -3);
  // 20 clicks a day, falling to 10 in the last 30 days.
  await db.gscDailyTotal.createMany({
    data: Array.from({ length: 90 }, (_, i) => ({ dataSourceId: source.id, date: dateFromKey(addDays(end, -i)), clicks: i < 30 ? 10 : 20, impressions: 100, position: 5 })),
  });
  return { owner, strategist, other, manager, offpage, client };
}

const lastMessage = () => db.chatMessage.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
const titles = async (userId: string) => (await db.notification.findMany({ where: { userId } })).map((n) => n.title);

describe("home page client boxes", () => {
  it("shows assigned clients to off-page staff and marks a dip", async () => {
    const { offpage, client } = await setup();
    const [box] = await clientBoxes(offpage);
    expect(box).toMatchObject({ id: client.id, dip: true, status: "Take action" });
    expect(box!.gsc![0]).toMatchObject({ prevTotal: 600, lastTotal: 300 });
    const stranger = await person("OFFPAGE", "Nia");
    expect(await clientBoxes(stranger)).toEqual([]);
    await expect(clientAction(stranger, { clientId: client.id, kind: "ping" }, null)).rejects.toThrow(/not found/);
  });

  it("never asks an owner, and hides paused clients", async () => {
    const { owner, strategist, client } = await setup();
    await db.client.update({ where: { id: client.id }, data: { strategicOwnerId: owner.id } });
    await db.clientAssignment.deleteMany({ where: { clientId: client.id, userId: strategist.id } });
    expect((await clientBoxes(owner))[0]!.strategist).toBeNull();
    await clientAction(owner, { clientId: client.id, face: "gsc", kind: "ask" }, null);
    expect((await lastMessage()).body).toContain("Hey team, what is the update on this?");
    await db.client.update({ where: { id: client.id }, data: { status: "PAUSED" } });
    expect(await clientBoxes(owner)).toEqual([]);
  });

  it("posts a ping with the numbers to the client chat and tells the manager", async () => {
    const { offpage, manager, client } = await setup();
    await clientAction(offpage, { clientId: client.id, kind: "ping" }, null);
    const message = await lastMessage();
    expect(message.body).toContain("Mo pinged Sol about Ayushya.");
    expect(message.body).toContain("Clicks: 600 → 300");
    expect(await titles(manager.id)).toContain("Mo pinged you about Ayushya");
    expect(await db.auditLog.count({ where: { action: "home.pinged" } })).toBe(1);
  });

  it("only allows each role its own actions", async () => {
    const { strategist, other, offpage, manager, client } = await setup();
    await expect(clientAction(offpage, { clientId: client.id, kind: "already", note: "nope" }, null)).rejects.toThrow(/permission/);
    await expect(clientAction(other, { clientId: client.id, kind: "already", note: "nope" }, null)).rejects.toThrow(/permission/);
    await expect(clientAction(manager, { clientId: client.id, kind: "ask" }, null)).rejects.toThrow(/permission/);
    await clientAction(other, { clientId: client.id, kind: "ping" }, null);
    await clientAction(strategist, { clientId: client.id, kind: "already", note: "Fixing meta titles" }, null);
    expect((await lastMessage()).body).toContain("Already in action on Ayushya: Fixing meta titles");
  });

  it("runs a meeting from request to accepted link", async () => {
    const { strategist, manager, offpage, client } = await setup();
    const now = new Date();
    const date = addDays(istDateKey(now), 1);
    await clientAction(strategist, { clientId: client.id, kind: "meet", withId: manager.id, date, time: "15:00" }, null);
    let [meet] = await upcomingMeets(manager);
    expect(meet).toMatchObject({ clientName: "Ayushya", accepted: false, toId: manager.id });
    expect(await upcomingMeets(offpage)).toEqual([]);
    await expect(answerMeet(strategist, { meetId: meet!.id, step: "accept" }, null)).rejects.toThrow(/Waiting/);
    await answerMeet(manager, { meetId: meet!.id, step: "retime", date, time: "17:00" }, null, new Date(now.getTime() + 1000));
    [meet] = await upcomingMeets(strategist);
    expect(meet).toMatchObject({ accepted: false, toId: strategist.id });
    await answerMeet(strategist, { meetId: meet!.id, step: "accept" }, null, new Date(now.getTime() + 2000));
    await answerMeet(manager, { meetId: meet!.id, step: "link", url: "https://meet.example.com/abc" }, null, new Date(now.getTime() + 3000));
    [meet] = await upcomingMeets(manager);
    expect(meet).toMatchObject({ accepted: true, url: "https://meet.example.com/abc" });
  });

  it("reads the Analytics side and sends its numbers", async () => {
    const { offpage, client } = await setup();
    await db.clientDataSource.create({ data: { clientId: client.id, kind: "GA4", externalId: "properties/1" } });
    process.env.DASHBOARD_ENV = "preview";
    try {
      const ga = await clientGaBox(offpage, client.id);
      if ("error" in ga) throw new Error(ga.error);
      expect(ga.metrics.map((m) => m.label)).toEqual(["Total users", "Organic users", "Organic sessions", "AI sessions"]);
      expect(ga.metrics.every((m) => m.lastTotal > 0)).toBe(true);
      await clientAction(offpage, { clientId: client.id, kind: "ping", face: "ga" }, null);
      expect((await lastMessage()).body).toContain("Organic sessions: ");
    } finally {
      delete process.env.DASHBOARD_ENV;
    }
  });
});
