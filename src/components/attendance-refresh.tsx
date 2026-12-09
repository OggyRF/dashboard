"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function AttendanceRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      // A refresh remounts the header attendance controls. Do not interrupt a
      // manager writing a logout note or any open attendance detail dialog.
      if (document.visibilityState !== "visible" || document.querySelector('[role="dialog"]')) return;
      const active = document.activeElement;
      if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement || (active instanceof HTMLElement && active.isContentEditable)) return;
      router.refresh();
    };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [router]);
  return null;
}
