import { Tabs } from "@/components/tabs";

export function AttendanceTabs({ active, owner, manager = false }: { active: string; owner: boolean; manager?: boolean }) {
  const tabs = [
    ...(!owner ? [{ href: "/attendance", label: "My attendance" }] : []),
    ...(owner || manager ? [
      { href: "/attendance/team", label: "Team Live" },
      { href: "/attendance/monthly", label: "Monthly Sheet" },
    ] : []),
    ...(owner ? [{ href: "/attendance/notes", label: "Work notes" }, { href: "/attendance/calendar", label: "Company Calendar" }] : []),
  ];
  return <Tabs tabs={tabs} active={active} />;
}
