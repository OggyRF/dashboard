// Pure rules behind the home page. No database here, so they are easy to test.
import type { Role } from "@/generated/prisma/enums";

export const QUOTES = [
  "Great things begin the moment you decide to give your best.",
  "Every expert was once a beginner who refused to stop.",
  "Your dedication today builds the success everyone celebrates tomorrow.",
  "Dream big, start small, and keep going.",
  "The work you put in on ordinary days creates extraordinary results.",
  "Believe in your ability. You have solved hard things before.",
  "Excellence is not one big act. It is the care you bring every day.",
  "A positive mind turns a challenge into a chance to shine.",
  "Success grows where effort is watered daily.",
  "Make today so good that tomorrow feels proud of it.",
  "Courage is taking the first step before you can see the whole path.",
  "Alone we do well. Together we do wonders.",
  "Every problem you solve makes you stronger than yesterday.",
  "Passion makes the work lighter and the results brighter.",
  "You don't have to be perfect to make a powerful difference.",
  "Rise with purpose, work with heart, finish with pride.",
  "Big wins are simply small wins that never stopped.",
  "Your ideas matter. Give them the chance to grow.",
  "Keep your eyes on the goal and your heart in the work.",
  "The best way to create the future is to build it today.",
  "Difficult roads often lead to the most beautiful results.",
  "Bring your energy. It is contagious in the best way.",
  "Growth begins where comfort ends.",
  "What you do with care today will speak for you for years.",
  "Stay hungry to learn and generous to share.",
  "Each new day is another chance to become your best.",
  "Discipline turns talent into greatness.",
  "A team that believes together achieves together.",
  "Do it with all your heart, and it will show.",
  "You are capable of more than you think. Start and see.",
];

// Changes every day, and people get different lines on the same day.
export function quoteFor(userId: string, dayKey: string): string {
  const day = Math.floor(Date.parse(`${dayKey}T00:00:00Z`) / 86_400_000);
  let person = 0;
  for (const c of userId) person = (person * 31 + c.charCodeAt(0)) >>> 0;
  return QUOTES[(day + person) % QUOTES.length]!;
}

// A fall of 15% or more against the 30 days before counts as a dip.
export const DIP = 0.15;

export type Trend = "dip" | "down" | "up";

export function trend(now: number, before: number): Trend {
  if (now >= before) return "up";
  return (before - now) / before >= DIP ? "dip" : "down";
}

export type ActionKind = "already" | "will" | "meet" | "ping" | "ask";
export type ClientPeople = { strategistId: string | null; managerId: string | null };

// Who may do what from a client box. By role and assignment, never by name.
export function clientActions(user: { id: string; role: Role }, people: ClientPeople, dipping: boolean): ActionKind[] {
  const { strategistId, managerId } = people;
  switch (user.role) {
    case "OWNER":
      return [...(strategistId && strategistId !== user.id ? (["ask"] as const) : []), "meet"];
    case "STRATEGY":
      if (!dipping || !strategistId) return [];
      return strategistId === user.id ? ["already", "will", "meet"] : ["ping"];
    case "EXECUTION":
      return ["meet"];
    case "OFFPAGE":
      return managerId && managerId !== user.id ? ["ping"] : [];
  }
}

export function pingTarget(role: Role, people: ClientPeople): string | null {
  return role === "OFFPAGE" ? people.managerId : people.strategistId;
}

// Share of this month's working days so far that the person came in. Sundays
// and holidays are not working days; leave, applied or not, lowers it.
export function attendancePercent(present: number, working: number): number {
  return working ? Math.round((present / working) * 100) : 100;
}
