import { useState, useEffect, useCallback, type ReactNode } from "react";
import { warmManuscriptTheme } from "@/themes/theme-warm-manuscript";
import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";
import { logInteraction } from "@/lib/dev-log";
import { THEMES } from "@/lib/themes";
import { ThemeContext } from "@/lib/theme-context";
import type { AppTheme } from "@/themes/theme-types";

const THEME_STORAGE_KEY = "bible-notes-theme";
export const DARK_MODE_STORAGE_KEY = "bible-notes-dark-mode";

function resolveInitialTheme(): AppTheme {
  const saved = readStorageItem("local", THEME_STORAGE_KEY);
  if (saved) {
    const match = THEMES.find((t) => t.name === saved);
    if (match) return match;
  }
  return warmManuscriptTheme;
}

function resolveInitialDarkMode(): boolean {
  return readStorageItem("local", DARK_MODE_STORAGE_KEY) === "true";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(resolveInitialTheme);
  const [darkMode, setDarkModeState] = useState<boolean>(
    resolveInitialDarkMode,
  );

  // Apply CSS vars and Tailwind dark class to :root whenever theme or dark mode changes
  useEffect(() => {
    const root = document.documentElement;
    const vars = darkMode ? theme.darkVars : theme.vars;
    for (const key of Object.keys(vars) as Array<keyof typeof vars>) {
      const value = vars[key];
      root.style.setProperty(key, value);
    }
    root.classList.toggle("dark", darkMode);
  }, [theme, darkMode]);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    logInteraction("preferences", "theme-changed", { theme: next.name });
    writeStorageItem("local", THEME_STORAGE_KEY, next.name);
  }, []);

  const setDarkMode = useCallback((dark: boolean) => {
    setDarkModeState(dark);
    logInteraction("preferences", "dark-mode-changed", { darkMode: dark });
    writeStorageItem("local", DARK_MODE_STORAGE_KEY, String(dark));
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, darkMode, setDarkMode }}>
      {children}
    </ThemeContext.Provider>
  );
}
