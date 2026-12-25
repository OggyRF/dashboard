"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { istShortDateTime } from "@/lib/ist-format";
import Link from "next/link";
import { Bell } from "lucide-react";
import { markNotificationsReadAction } from "@/server/actions/messages";

export type NotificationItem = { id: string; title: string; link: string | null; readAt: Date | string | null; createdAt: Date | string };

export function NotificationBell({ items, unread }: { items: NotificationItem[]; unread: number }) {
  const [open, setOpen] = useState(false);
  // Dismissed cards stay away in this browser tab; the record itself is kept.
  const [hidden, setHidden] = useState<string[]>([]);
  const shown = items.filter((n) => !hidden.includes(n.id));

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => { setOpen((o) => !o); if (!open && unread) void markNotificationsReadAction(); }}
        className="btn-secondary relative px-2.5"
        aria-label={unread ? `${unread} unread notifications` : "Notifications"}
        title="Alerts"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="brand-gradient absolute -top-1.5 -right-1.5 min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold text-brand-ink ring-2 ring-surface">{unread}</span>
        )}
      </button>
      {/* Outside the header: its blur would otherwise trap a fixed panel inside it. */}
      {open && createPortal(
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="nc" role="region" aria-label="Notification Centre">
            <div className="nc-card flex items-center justify-between !py-2 text-base font-bold">
              Notification Centre
              <button type="button" className="nc-x" aria-label="Close notifications" onClick={() => setOpen(false)}>✕</button>
            </div>
            {shown.length === 0 && <p className="nc-card">No notifications.</p>}
            {shown.slice(0, 6).map((n) => {
              const body = (
                <>
                  <span className={`block ${n.readAt ? "" : "font-semibold"}`}>{n.title}</span>
                  <span className="mt-0.5 block text-xs opacity-75">{when(n.createdAt)}</span>
                </>
              );
              return (
                <div key={n.id} className="nc-card flex items-start gap-3">
                  <Bell className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0 flex-1">{n.link ? <Link href={n.link} onClick={() => setOpen(false)} className="block">{body}</Link> : body}</div>
                  <button type="button" className="nc-x" aria-label="Dismiss" onClick={() => setHidden([...hidden, n.id])}>✕</button>
                </div>
              );
            })}
            {shown.length > 6 && <p className="nc-card !py-2 text-center text-xs">{shown.length - 6} more notifications</p>}
            {shown.length > 0 && <button type="button" className="nc-card self-end !py-2 font-semibold" onClick={() => setHidden(items.map((n) => n.id))}>Clear all</button>}
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}

function when(date: Date | string) {
  return istShortDateTime(date);
}
