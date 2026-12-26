import type { Role } from "@/generated/prisma/enums";

// Role-level permissions from section 4 of the architecture plan. Client-scoped
// checks (assigned clients) are added on top of these when clients exist.
export const PERMISSIONS = {
  "dashboard.view": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  // Owners do not track their own attendance (Aarif, 5 Oct 2026); they see the team's.
  // Home page client boxes (Aarif, 25 Dec 2026): off-page staff see the numbers
  // too. Which clients is still decided by assignment.
  "home.clientNumbers": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "attendance.own": ["STRATEGY", "EXECUTION", "OFFPAGE"],
  "attendance.viewAll": ["OWNER"],
  "attendance.teamRead": ["OWNER", "STRATEGY"],
  "attendance.correct": ["OWNER"],
  "leave.apply": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "leave.approve": ["OWNER"],
  "leave.teamRead": ["OWNER", "STRATEGY"],
  "messages.sendToOwners": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "messages.ownerInbox": ["OWNER"],
  "chat.use": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "users.manage": ["OWNER"],
  "clients.viewAll": ["OWNER", "STRATEGY"],
  "clients.browse": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "clients.viewAssigned": ["OWNER", "STRATEGY", "EXECUTION"],
  "clients.edit": ["OWNER", "STRATEGY", "EXECUTION"],
  "offpage.plan": ["OWNER", "STRATEGY", "EXECUTION"],
  "offpage.tick": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "offpage.review": ["OWNER", "STRATEGY", "EXECUTION"],
  // Daily task lists (Aarif, 6 Oct 2026): leads plan each day, staff tick it off.
  "daily.assign": ["OWNER", "STRATEGY", "EXECUTION"],
  "team.overview": ["OWNER", "STRATEGY", "EXECUTION"],
  "daily.own": ["STRATEGY", "EXECUTION", "OFFPAGE"],
  "google.connect": ["OWNER", "STRATEGY"],
  "google.syncNow": ["OWNER", "STRATEGY", "EXECUTION"],
  "strategy.edit": ["OWNER", "STRATEGY"],
  "strategy.view": ["OWNER", "STRATEGY", "EXECUTION"],
  // Off-page staff read the rankings of the clients they are assigned to.
  // Plan of action (Aarif, 26 Dec 2026): strategists write it, assigned people
  // see their own tasks, owners answer requests to move its due date.
  "poa.view": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "poa.edit": ["OWNER", "STRATEGY"],
  "poa.approveDate": ["OWNER"],
  "rankings.view": ["OWNER", "STRATEGY", "EXECUTION", "OFFPAGE"],
  "tasks.manage": ["OWNER", "STRATEGY", "EXECUTION"],
  "tasks.qa": ["OWNER", "STRATEGY", "EXECUTION"],
  "seoRecords.edit": ["OWNER", "STRATEGY", "EXECUTION"],
  "reports.edit": ["OWNER", "STRATEGY"],
  "reports.approve": ["OWNER", "STRATEGY"],
  // Permanent deletes of clients, tasks and off-page activities (Aarif, 12 Oct 2026).
  "data.delete": ["OWNER"],
  "audit.view": ["OWNER"],
  "settings.manage": ["OWNER"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  STRATEGY: "Strategy",
  EXECUTION: "Execution",
  OFFPAGE: "Off-page",
};
