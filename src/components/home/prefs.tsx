"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { ANIMATION_KEY } from "./scene-player";

// Theme and animation choices are kept in this browser.
const THEME_KEY = "hd-theme";
const CHANGED = "hd-prefs";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
  window.dispatchEvent(new Event(CHANGED));
}

export function ThemeScope({ children }: { children: React.ReactNode }) {
  const light = useSyncExternalStore(subscribe, () => read(THEME_KEY) === "light", () => false);
  return <div className={`hd-home ${light ? "hd-lite" : ""}`}>{children}</div>;
}

export function ThemeButton() {
  const light = useSyncExternalStore(subscribe, () => read(THEME_KEY) === "light", () => false);
  const label = light ? "Switch to dark theme" : "Switch to light theme";
  return (
    <button type="button" className="hd-themebtn" aria-label={label} title={label} onClick={() => save(THEME_KEY, light ? "dark" : "light")}>
      {light ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
    </button>
  );
}

export function AnimationSwitch() {
  const on = useSyncExternalStore(subscribe, () => read(ANIMATION_KEY) !== "off", () => true);
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => save(ANIMATION_KEY, on ? "off" : "on")} className="mx-3 flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm text-white/65 hover:bg-white/6 hover:text-white">
      <span>Animation {on ? "on" : "off"}</span>
      <span className={`relative h-5 w-9 rounded-full ${on ? "bg-brand" : "bg-white/20"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white ${on ? "right-0.5" : "left-0.5"}`} />
      </span>
    </button>
  );
}
