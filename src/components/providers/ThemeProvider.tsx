"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

type ThemeMode = "light" | "dark" | "system";

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  setTheme: (theme: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<"light" | "dark">("light");

  useEffect(() => {
    // The pre-paint script has already applied an explicitly saved browser preference.
    setThemeState(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    const explicitTheme = next === "dark" ? "dark" : "light";
    document.documentElement.classList.toggle("dark", explicitTheme === "dark");
    setThemeState(explicitTheme);
    try {
      window.localStorage.setItem("accountio-lms-theme", explicitTheme);
    } catch {
      // The current page can still apply the choice when browser storage is blocked.
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme: theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
