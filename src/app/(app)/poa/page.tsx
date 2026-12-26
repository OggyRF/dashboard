import { PoaBoard } from "@/components/poa/board";
import { requirePermission } from "@/lib/auth/current-user";
import { poaView } from "@/services/poa";

export default async function PoaPage({ searchParams }: PageProps<"/poa">) {
  const user = await requirePermission("poa.view");
  const { client, month } = await searchParams;
  const view = await poaView(user, { client: typeof client === "string" ? client : undefined, month: typeof month === "string" ? month : undefined });
  return <PoaBoard key={`${view.client?.id ?? ""}|${view.month}`} view={view} />;
}
