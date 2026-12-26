import { RankingsBoard } from "@/components/rankings/board";
import { requirePermission } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { rankingsView } from "@/services/rankings";

export default async function RankingsPage({ searchParams }: PageProps<"/rankings">) {
  const user = await requirePermission("rankings.view");
  const { client } = await searchParams;
  const view = await rankingsView(user, typeof client === "string" ? client : undefined);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-bold">Rankings</h1>
      <p className="mb-4 text-sm text-muted">SERP positions for every client, read from each client&apos;s Google Sheet</p>
      <RankingsBoard view={view} canLink={can(user.role, "strategy.edit")} />
    </div>
  );
}
