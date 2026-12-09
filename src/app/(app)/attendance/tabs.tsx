import { Tabs } from "@/components/tabs";
import { requireUser } from "@/lib/auth/current-user";
import { pendingLeaveCount } from "@/services/leave";

export async function AttendanceTabs({ active, owner, manager = false }: { active: string; owner: boolean; manager?: boolean }) {
  const pending = owner ? await pendingLeaveCount(await requireUser()) : 0;
  const tabs = [
    ...(!owner ? [{ href: "/attendance", label: "My attendance" }] : []),
    ...(owner || manager ? [
      { href: "/attendance/team", label: "Team Live" },
      { href: "/attendance/monthly", label: "Monthly Sheet" },
    ] : []),
    { href: "/attendance/leave", label: "Apply Leave", count: pending },
    ...(owner ? [{ href: "/attendance/notes", label: "Work notes" }, { href: "/attendance/calendar", label: "Company Calendar" }] : []),
  ];
  return <Tabs tabs={tabs} active={active} />;
}
