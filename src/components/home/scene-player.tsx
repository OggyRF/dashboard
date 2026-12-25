"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useNowSecond } from "@/components/clock";
import { BREAK_ALLOWANCE_MINUTES } from "@/lib/attendance/compute";
import { pressAttendanceButton } from "@/server/actions/attendance";
import { BREAK_SCENE, LOGIN_SCENE, LOGOUT_SCENE } from "./scenes";
import "./scenes.css";

export type Scene = "login" | "logout" | "break" | null;
const EVENT = "hd-scene";
export const ANIMATION_KEY = "hd-animations";

// Called by the attendance buttons after the server has accepted the press.
// breakUsed is the break taken before this one, in seconds.
export function playScene(scene: Scene, breakUsed = 0) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { scene, breakUsed } }));
}

export function animationsOn() {
  try {
    return localStorage.getItem(ANIMATION_KEY) !== "off" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

const LENGTH = { login: 4400, logout: 3800 };
const HTML = { login: LOGIN_SCENE, logout: LOGOUT_SCENE, break: BREAK_SCENE };

export function ScenePlayer({ name }: { name: string }) {
  const [playing, setPlaying] = useState<{ scene: Exclude<Scene, null>; breakUsed: number; at: number; path: string } | null>(null);
  const path = usePathname();
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const second = useNowSecond();

  useEffect(() => {
    const onScene = (e: Event) => {
      const { scene, breakUsed } = (e as CustomEvent<{ scene: Scene; breakUsed: number }>).detail;
      setPlaying(scene && animationsOn() ? { scene, breakUsed, at: Date.now(), path: window.location.pathname } : null);
    };
    window.addEventListener(EVENT, onScene);
    return () => window.removeEventListener(EVENT, onScene);
  }, []);

  // Moving to another page closes the scene.
  if (playing && playing.path !== path) setPlaying(null);

  useEffect(() => {
    const el = host.current;
    if (!el || !playing) return;
    const side = window.innerWidth >= 768 ? 256 : 0;
    const width = window.innerWidth - side;
    const fit = Math.min(1, width / 640);
    el.style.setProperty("--hd-side", `${side}px`);
    el.style.setProperty("--hd-fit", String(fit));
    el.style.setProperty("--hd-zoom", String(Math.min(width / (505 * fit), window.innerHeight / (316 * fit))));
    el.innerHTML = HTML[playing.scene];
    el.querySelectorAll("[data-name]").forEach((n) => (n.textContent = name));
    // The laptop screen shows a small copy of the page behind it.
    const screen = el.querySelector("[data-screen]");
    const main = document.querySelector("main");
    if (screen && main) {
      const copy = main.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("[id],[role=dialog],script,iframe,.hd-anim").forEach((n) => (n.matches("[id]") ? n.removeAttribute("id") : n.remove()));
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      copy.className = "hd-mini";
      copy.style.width = `${main.clientWidth || 1000}px`;
      copy.style.transform = `scale(${496 / (main.clientWidth || 1000)})`;
      screen.appendChild(copy);
    }
    if (playing.scene === "break") return;
    const timer = window.setTimeout(() => setPlaying(null), LENGTH[playing.scene]);
    return () => window.clearTimeout(timer);
  }, [playing, name]);

  // The break scene counts down the time that is left.
  useEffect(() => {
    if (playing?.scene !== "break" || second === null) return;
    const left = Math.max(0, BREAK_ALLOWANCE_MINUTES * 60 - playing.breakUsed - Math.max(0, second - Math.floor(playing.at / 1000)));
    const text = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
    host.current?.querySelectorAll("[data-break]").forEach((n) => (n.textContent = text));
  }, [playing, second]);

  if (!playing) return null;
  return (
    <div
      ref={host}
      className="hd-anim"
      role="status"
      aria-label={playing.scene === "break" ? "Break time" : playing.scene === "login" ? "Logging in" : "Logging out"}
      onClick={(e) => {
        const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
        if (!act) return;
        setPlaying(null);
        if (act === "resume") void pressAttendanceButton("BREAK_END").then(() => router.refresh());
      }}
    />
  );
}
