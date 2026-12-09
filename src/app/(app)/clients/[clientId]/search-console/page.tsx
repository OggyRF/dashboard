import Link from "@/components/feedback-link";
import { redirect } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Stat } from "@/components/stat-tile";
import { GscDateControls, GscWorkspace } from "@/components/gsc-workspace";
import { ClientPropertyForm, SyncNowButton } from "@/components/google-forms";
import { TrendChart } from "@/components/trend-chart";
import { requireUser } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { formatDayKey, shiftMonth } from "@/lib/dates";
import { GoogleError, googleConfigured, type GscSite } from "@/lib/google/api";
import { siteChoices, formatCount, formatCtr, formatPosition, siteLabel, syncLabel } from "@/lib/gsc-labels";
import { formatDateTime } from "@/lib/time";
import { getClient } from "@/services/clients";
import { isGoogleConnected, listProperties, suggestProperty } from "@/services/google";
import { RANGES } from "@/services/gsc";
import { workspaceOverview } from "@/services/gsc-workspace";

export const maxDuration = 60;

export default async function SearchConsolePage({ params, searchParams }: PageProps<"/clients/[clientId]/search-console">) {
  const user = await requireUser();
  const { clientId } = await params;
  const query = await searchParams;
  const { client, access } = await getClient(user, clientId);
  if (access !== "full") redirect(`/clients/${clientId}`);
  const input = Object.fromEntries(Object.entries(query).filter(([,v])=>typeof v==="string")) as Record<string,string>;
  const view = await workspaceOverview(user,clientId,input);
  const canEdit = can(user.role, "clients.edit");
  const base = `/clients/${clientId}/search-console`;

  // Picking (or changing) the property.
  if (!view.source || query.change) {
    const connected = googleConfigured() && (await isGoogleConnected());
    let sites: GscSite[] = [];
    let error: string | null = null;
    if (connected && canEdit) {
      try {
        sites = await listProperties(user);
      } catch (e) {
        if (!(e instanceof GoogleError)) throw e;
        error = e.message;
      }
    }
    return (
      <section className="card max-w-xl space-y-3">
        <h2 className="text-lg font-bold">{view.source ? "Change Search Console property" : "Link Search Console"}</h2>
        {!connected ? (
          <p className="text-sm text-muted">
            Google is not connected yet.{" "}
            {can(user.role, "google.connect") ? <Link href="/settings/google" className="font-semibold text-brand">Connect it in Settings › Google</Link> : "An owner can connect it in Settings › Google."}
          </p>
        ) : !canEdit ? (
          <p className="text-sm text-muted">No property is linked yet. The strategist or project manager can link one.</p>
        ) : error ? (
          <p role="alert" className="text-sm text-danger">{error}</p>
        ) : (
          <>
            <p className="text-sm text-muted">Pick this client&apos;s property. Its last 16 months of data are then pulled in the background.</p>
            <ClientPropertyForm clientId={clientId} choices={siteChoices(sites)} current={view.source?.externalId ?? ""} suggested={suggestProperty(client.website, sites.map((s) => s.siteUrl))} />
          </>
        )}
        {view.source && <Link href={base} className="inline-block text-sm text-muted hover:text-brand">← Back to the data</Link>}
      </section>
    );
  }

  const status = syncLabel(view.source);

  return (
    <div className="space-y-5">
      <section className="card flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold">{siteLabel(view.source.externalId)}</span>
            <a href={`https://search.google.com/search-console?resource_id=${encodeURIComponent(view.source.externalId)}`} target="_blank" rel="noreferrer" className="text-muted hover:text-brand" title="Open in Search Console">
              <ExternalLink className="h-4 w-4" />
            </a>
            {canEdit && <Link href={`${base}?change=1`} className="text-sm text-brand hover:underline">Change</Link>}
          </div>
          <div className={`text-sm ${status.tone === "danger" ? "text-danger" : status.tone === "success" ? "text-success" : "text-muted"}`}>
            {status.text}
            {view.source.lastSyncAt && <span className="text-muted"> · last pulled {formatDateTime(view.source.lastSyncAt)}</span>}
          </div>
        </div>
        {can(user.role, "google.syncNow") && <SyncNowButton clientId={clientId} />}
      </section>

      {!view.limits ? <section className="card text-sm text-muted">No data yet. Press Sync now to start the first pull.</section> : <>
        <GscDateControls key={JSON.stringify(input)} base={base} presets={RANGES} limits={view.limits} selection={view.selection} input={input}/>
        {view.selection.warning&&<p role="alert" className="text-sm text-warning">{view.selection.warning}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"><span>Website totals · {formatDayKey(view.selection.current.start,{day:"numeric",month:"short",year:"numeric"})} – {formatDayKey(view.selection.current.end,{day:"numeric",month:"short",year:"numeric"})}</span><span>{view.selection.previous?"Compared with "+formatDayKey(view.selection.previous.start,{day:"numeric",month:"short",year:"numeric"})+" – "+formatDayKey(view.selection.previous.end,{day:"numeric",month:"short",year:"numeric"}):view.selection.mode==="none"?"Comparison disabled":"Comparison unavailable in synced history"}</span></div>
        {view.totals?<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Clicks" value={formatCount(view.totals.clicks)} now={view.totals.clicks} before={view.previous?.clicks} format={formatCount} isCount tone="brand"/>
          <Stat label="Impressions" value={formatCount(view.totals.impressions)} now={view.totals.impressions} before={view.previous?.impressions} format={formatCount} isCount/>
          <Stat label="Average CTR" value={formatCtr(view.totals.ctr)} now={view.totals.ctr} before={view.previous?.ctr} format={formatCtr}/>
          <Stat label="Average position" value={formatPosition(view.totals.position)} now={view.totals.position} before={view.previous?.position} format={formatPosition} lowerIsBetter/>
        </div>:<p className="card text-sm text-muted">No saved website totals for this period.</p>}
        <section className="card"><div className="mb-2 flex flex-wrap items-center gap-4 text-xs"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-brand"/>Clicks</span><span className="inline-flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-foreground/55"/>Impressions</span>{view.bucket>1&&<span className="text-muted">Shown in 7-day groups</span>}</div><TrendChart points={view.series} weekly={view.bucket>1}/></section>
        <GscWorkspace key={JSON.stringify(view.selection)} clientId={clientId} userId={user.id} current={view.selection.current} previous={view.selection.previous} brandDefault={client.name} snapshotMonth={shiftMonth(view.limits.latest.slice(0,7),-1)} base={base} configured={googleConfigured()}/>
      </>}
    </div>
  );
}
