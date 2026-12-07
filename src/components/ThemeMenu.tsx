import { useEffect, useRef, useState } from "react";

// Colour themes, for fun. Each id is a [data-theme] block in styles.css; "" follows the system's light or dark.
const THEMES: [id: string, label: string][] = [
  ["", "System"],
  ["paper", "Paper"],
  ["midnight", "Midnight"],
  ["terminal", "Terminal"],
  ["synthwave", "Synthwave"],
  ["sunset", "Sunset"],
  ["ocean", "Ocean"],
  ["sakura", "Sakura"],
];

// The choice is the reader's, not the comparison's, so it stays in this browser instead of the shared link.
// index.html applies it before the first paint.
export function ThemeMenu() {
  const menu = useRef<HTMLDetailsElement>(null);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? "");
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) menu.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const choose = (id: string) => {
    if (id) document.documentElement.dataset.theme = id;
    else delete document.documentElement.dataset.theme;
    try {
      if (id) localStorage.setItem("theme", id);
      else localStorage.removeItem("theme");
    } catch { /* private browsing: the theme lasts until the page reloads */ }
    setTheme(id);
    menu.current?.removeAttribute("open");
  };

  return (
    <details className="theme-menu" ref={menu}>
      <summary className="ghost" aria-label="Colour theme">
        <span className="theme-dot" data-theme={theme || undefined} aria-hidden="true" /> Theme
      </summary>
      <div className="theme-list" role="radiogroup" aria-label="Colour theme">
        {THEMES.map(([id, label]) => (
          <button type="button" key={id} role="radio" aria-checked={theme === id} onClick={() => choose(id)}>
            <span className={id ? "theme-dot" : "theme-dot system"} data-theme={id || undefined} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </details>
  );
}
