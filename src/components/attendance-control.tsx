"use client";

import Link from "@/components/feedback-link";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Coffee, Laptop, LogIn, LogOut, NotebookPen, Play, Timer, type LucideIcon } from "lucide-react";
import { useFeedback, FeedbackButton } from "@/components/feedback";
import { useNowSecond } from "@/components/clock";
import { useIsDesktop } from "@/components/presence";
import { BREAK_ALLOWANCE_MINUTES, STATE_LABELS, type EventType } from "@/lib/attendance/compute";
import type { TodayView } from "@/services/attendance";
import { playScene } from "@/components/home/scene-player";
import { pressAttendanceButton, loadTodayReportAction, saveReportDraftAction } from "@/server/actions/attendance";

const BUTTONS: Record<EventType, { label: string; style: string; icon: LucideIcon }> = {
  LOGIN: { label: "Log in", style: "btn-primary", icon: LogIn },
  BREAK_START: { label: "Start break", style: "btn-secondary", icon: Coffee },
  BREAK_END: { label: "Resume", style: "btn-primary", icon: Play },
  LOGOUT: { label: "Log out", style: "btn-danger", icon: LogOut },
};

const STATE_PILL = {
  NOT_STARTED: { pill: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
  WORKING: { pill: "bg-success/10 text-success", dot: "bg-success animate-pulse" },
  ON_BREAK: { pill: "bg-warning/10 text-warning", dot: "bg-warning animate-pulse" },
  LOGGED_OUT: { pill: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
} as const;

const ALLOWANCE_SECONDS = BREAK_ALLOWANCE_MINUTES * 60;

// Attendance buttons and live timers. Times come from the server; the browser
// only counts on from the server's last answer, second by second.
export function AttendanceControl({ initial, size = "compact" }: { initial: TodayView; size?: "compact" | "banner" }) {
  const notify = useFeedback();
  const [activeAction,setActiveAction] = useState<EventType|null>(null);
  const [today, setToday] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [askNote, setAskNote] = useState(false);
  const second = useNowSecond();
  const desktop = useIsDesktop();

  const { summary } = today;
  const since = second === null ? 0 : Math.max(0, second - Math.floor(Date.parse(today.asOf) / 1000));
  const live = summary.state === "WORKING" || summary.state === "ON_BREAK";
  const worked = summary.workedSeconds + (summary.state === "WORKING" ? since : 0);
  const onBreak = summary.breakSeconds + (summary.state === "ON_BREAK" ? since : 0);
  const breakLeft = ALLOWANCE_SECONDS - onBreak;
  const sessionStart = summary.sessionStartedAt ? Math.floor(Date.parse(String(summary.sessionStartedAt)) / 1000) : null;
  const sinceLogin = live && sessionStart !== null && second !== null ? Math.max(0, second - sessionStart) : 0;

  function press(type: EventType, note?: string) {
    if(pending) return;
    setActiveAction(type);
    // Log out first asks what was done today.
    if (type === "LOGOUT" && note === undefined) {
      startTransition(async () => {
        const latest = await loadTodayReportAction();
        if (latest.today) setToday(latest.today);
        if (latest.error) {setError(latest.error);notify(latest.error,true);}
        setAskNote(true);
      });
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await pressAttendanceButton(type, note);
      if (result.error) {setError(result.error);notify(result.error,true);}
      if (result.today) {
        if (!result.error) playScene(({LOGIN:"login",BREAK_START:"break",BREAK_END:null,LOGOUT:"logout"} as const)[type], result.today.summary.breakSeconds);
        setToday(result.today);
        notify(({LOGIN:"Attendance started",BREAK_START:"Break started",BREAK_END:"Work resumed",LOGOUT:"Attendance ended and work report saved"})[type]);
        setAskNote(false);
      }
    });
  }

  const noteDialog = askNote && (
    <WorkNoteDialog
      dayKey={today.dayKey}
      initial={today.workNoteDraft ?? today.workNote ?? ""}
      pending={pending}
      error={error}
      onCancel={() => { setAskNote(false); setError(null); }}
      onSubmit={(note) => press("LOGOUT", note)}
    />
  );

  // Phones can see the timer but not clock in or out.
  const buttons = !desktop ? [] : today.allowed.map((type) => {
    const Icon = BUTTONS[type].icon;
    return (
      <FeedbackButton key={type} busy={pending&&activeAction===type} type="button" disabled={pending || (type === "LOGIN" && today.pendingReports.length > 0)} onClick={() => press(type)} className={size === "compact" ? `${BUTTONS[type].style} py-1.5` : `hd-btn hd-btn-${type}`}>
        <Icon className={size === "compact" ? "h-4 w-4" : "h-5 w-5"} />
        {BUTTONS[type].label}
      </FeedbackButton>
    );
  });
  const reportLink = today.pendingReports.length > 0 ? <Link href="/attendance#work-reports" className="text-sm font-medium text-warning underline">Complete {today.pendingReports.length} pending work report(s) to start attendance</Link> : null;
  const pill = STATE_PILL[summary.state];

  if (size === "compact") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <span className={`chip ${pill.pill}`}>
          <span className={`h-2 w-2 rounded-full ${pill.dot}`} />
          {STATE_LABELS[summary.state]}
        </span>
        {summary.state === "WORKING" && (
          <span className="flex items-center gap-1.5 text-sm font-semibold tabular-nums" title="Time since log in">
            <Timer className="h-4 w-4 text-brand" />
            {hms(sinceLogin)}
          </span>
        )}
        {summary.state === "ON_BREAK" && (
          <span className={`flex items-center gap-1.5 text-sm font-semibold tabular-nums ${breakLeft < 0 ? "text-danger" : "text-warning"}`} title="Break time left today">
            <Coffee className="h-4 w-4" />
            {breakLeft < 0 ? `Over by ${ms(-breakLeft)}` : `${ms(breakLeft)} left`}
          </span>
        )}
        {buttons}
        {reportLink}
        {desktop === false && (
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <Laptop className="h-4 w-4" />
            Use your laptop to clock in
          </span>
        )}
        {error && !askNote && <span role="alert" className="text-sm text-danger">{error}</span>}
        {noteDialog}
      </div>
    );
  }

  // The Home banner: timers on the left, buttons on the right.
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-11 gap-y-6">
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        <div>
          <div className="hd-mut text-[13px]">Work time today</div>
          <div className="text-[42px] leading-tight font-semibold tabular-nums">{hms(worked)}</div>
        </div>
        <div>
          <div className="hd-mut text-[13px]">{breakLeft < 0 ? "Break over by" : "Break left"}</div>
          <div className={`text-[42px] leading-tight font-semibold tabular-nums ${breakLeft < 0 ? "text-danger" : ""}`}>{ms(Math.abs(breakLeft))}</div>
        </div>
      </div>
      <div className="ml-auto flex flex-col items-end gap-2 text-right">
        <div className="flex flex-wrap justify-end gap-3">{buttons}</div>
        {summary.state === "LOGGED_OUT" && today.stoppedAt && <span className="hd-mut max-w-sm text-sm">Your timer stopped at {time(today.stoppedAt)} because the laptop went quiet. Press Log in to start again.</span>}
        {desktop === false && <span className="hd-mut text-sm">Use your laptop to clock in</span>}
        {reportLink}
        {error && !askNote && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
      {noteDialog}
    </div>
  );
}

export const WORK_NOTE_MIN = 10;

// Shown when Log out is pressed: today's work must be written down first.
function WorkNoteDialog({ dayKey, initial, pending, error, onCancel, onSubmit }: { dayKey: string; initial: string; pending: boolean; error: string | null; onCancel: () => void; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [draftMessage, setDraftMessage] = useState("");
  useEffect(() => {
    if (note === saved || pending) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const result = await saveReportDraftAction(dayKey,note);
        if (!cancelled) { if (result.error) setDraftMessage(result.error); else { setSaved(note); setDraftMessage("Draft saved"); } }
      } catch { if (!cancelled) setDraftMessage("Draft could not be saved. Try again when online."); }
    }, 900);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [note,saved,dayKey,pending]);
  const short = note.trim().length < WORK_NOTE_MIN;
  // Drawn on <body>: inside the dark Home banner it would inherit white text and hide what is written.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="work-note-title">
      <form
        className="feedback-popup w-full max-w-lg space-y-3 rounded-2xl bg-surface p-5 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          if (!short) onSubmit(note.trim());
        }}
      >
        <h2 id="work-note-title" className="flex items-center gap-2 text-lg font-bold"><NotebookPen className="h-5 w-5 text-brand" />What did you work on today?</h2>
        <p className="text-sm text-muted">Write a short note before logging out. The owners can see it in your attendance.</p>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={6}
          maxLength={3000}
          autoFocus
          placeholder={"e.g.\n- IIT Bombay: 2 guest posts uploaded\n- Printery Dubai: keyword research for the blog\n- Fixed meta titles on Cafe Bloom"}
          aria-label="Today's work"
          className="field"
        />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <p role="status" className="text-xs text-muted">{draftMessage || (note !== saved ? "Saving draft…" : "Your report is submitted when you log out.")}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-muted">{short ? `At least ${WORK_NOTE_MIN} characters.` : "You can log in again later if needed."}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={pending || short} className="btn-danger"><LogOut className="h-4 w-4" />Save and log out</button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}


const pad = (n: number) => String(n).padStart(2, "0");

// 01:05:09
function hms(total: number) {
  const s = Math.max(0, Math.floor(total));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

// 45:09, or 1:05:09 past an hour
function ms(total: number) {
  const s = Math.max(0, Math.floor(total));
  return s >= 3600 ? hms(s).replace(/^0/, "") : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}


function time(d: Date | string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}
