import Link from "@/components/feedback-link";

export function Tabs({ tabs, active }: { tabs: { href: string; label: string; count?: number }[]; active: string }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === active ? "page" : undefined}
          className={`-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-2 text-sm ${t.href === active ? "border-brand font-medium text-brand" : "border-transparent text-muted hover:text-foreground"}`}
        >
          {t.label}
          {!!t.count && <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white" aria-label={`${t.count} pending approvals`}>{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}
