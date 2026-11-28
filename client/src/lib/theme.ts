export type Theme = "dark" | "light";
const KEY = "luminaTheme";
export function initialTheme(): Theme {
  const s = localStorage.getItem(KEY);
  if (s === "light" || s === "dark") return s;
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
export function applyTheme(t: Theme, highContrast = false) {
  const r = document.documentElement;
  r.classList.toggle("light", t === "light");
  r.classList.toggle("dark", t === "dark");
  r.classList.toggle("hc", highContrast); // high contrast always uses its own dark palette
  r.style.colorScheme = highContrast ? "dark" : t;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute("content", t === "light" && !highContrast ? "#f6f7fb" : "#0b1220");
}
export function saveTheme(t: Theme) { localStorage.setItem(KEY, t); }
