import React, { createContext, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";

// ── HC Mode storage key (user-scoped via suffix added at runtime) ──────────────
const HC_STORAGE_KEY = "erp-hc-mode";

interface ThemeContextType {
  theme: Theme;
  toggleTheme?: () => void;
  switchable: boolean;
  // ── High-Contrast Accountant Mode ──────────────────────────────────────────
  /** true = .acct-mode CSS class is active on the main content wrapper */
  hcMode: boolean;
  /** Toggle high-contrast mode and persist to localStorage */
  toggleHcMode: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: React.ReactNode;
  defaultTheme?: Theme;
  switchable?: boolean;
}

export function ThemeProvider({
  children,
  defaultTheme = "light",
  switchable = false,
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(() => {
    if (switchable) {
      const stored = localStorage.getItem("theme");
      return (stored as Theme) || defaultTheme;
    }
    return defaultTheme;
  });

  // ── High-Contrast Mode state — persisted in localStorage ─────────────────
  const [hcMode, setHcMode] = useState<boolean>(() => {
    try { return localStorage.getItem(HC_STORAGE_KEY) === "1"; } catch { return false; }
  });

  const toggleHcMode = () => setHcMode(prev => {
    const next = !prev;
    try { localStorage.setItem(HC_STORAGE_KEY, next ? "1" : "0"); } catch {}
    return next;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    if (switchable) {
      localStorage.setItem("theme", theme);
    }
  }, [theme, switchable]);

  const toggleTheme = switchable
    ? () => {
        setTheme(prev => (prev === "light" ? "dark" : "light"));
      }
    : undefined;

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, switchable, hcMode, toggleHcMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return context;
}

/**
 * useHcMode — convenience hook for components that only need accountant mode.
 * Returns [hcMode, toggleHcMode] — same shape as the old local useState pair.
 */
export function useHcMode(): [boolean, () => void] {
  const { hcMode, toggleHcMode } = useTheme();
  return [hcMode, toggleHcMode];
}
