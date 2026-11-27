import { useSyncExternalStore } from "react";

/* Choices kept on this device: the theme, and the pet. Nothing here touches the account. */
export type ThemeChoice = "system" | "light" | "dark";
export interface Prefs { theme: ThemeChoice; pet: boolean; petName: string }

const KEY = "envelope:prefs";
const DEFAULTS: Prefs = { theme: "system", pet: true, petName: "Loonie" };
const listeners = new Set<() => void>();
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function load(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    return {
      theme: saved.theme === "light" || saved.theme === "dark" ? saved.theme : "system",
      pet: saved.pet !== false,
      petName: typeof saved.petName === "string" && saved.petName.trim() ? saved.petName.trim().slice(0, 16) : DEFAULTS.petName,
    };
  } catch { return DEFAULTS; }
}
let prefs = load();
let theme = resolve();

function resolve(): "light" | "dark" { return prefs.theme === "system" ? (systemDark.matches ? "dark" : "light") : prefs.theme; }
function apply() {
  theme = resolve();
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0c1020" : "#f3f4f8");
  listeners.forEach((l) => l());
}
systemDark.addEventListener("change", apply);
apply();

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private windows can refuse storage; the choice still holds for this visit */ }
  apply();
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const usePrefs = () => useSyncExternalStore(subscribe, () => prefs);
/** The theme on screen right now, after "system" has been worked out. */
export const useTheme = () => useSyncExternalStore(subscribe, () => theme);
