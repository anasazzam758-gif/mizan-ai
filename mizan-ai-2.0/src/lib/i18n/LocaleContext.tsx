"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type Locale = "ar" | "en";

interface LocaleContextValue {
  locale: Locale;
  isRtl: boolean;
  toggleLocale: () => void;
  setLocale: (loc: Locale) => void;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "ar",
  isRtl: true,
  toggleLocale: () => {},
  setLocale: () => {},
});

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("ar");

  useEffect(() => {
    const saved = localStorage.getItem("mizan_locale") as Locale | null;
    if (saved === "ar" || saved === "en") setLocaleState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    localStorage.setItem("mizan_locale", locale);
  }, [locale]);

  const syncNotificationLanguage = (loc: Locale) => {
    // Best-effort sync to user's notification preferences if signed in (silently ignored for guests)
    fetch("/api/notifications/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: loc }),
    }).catch(() => {});
  };

  const toggleLocale = () =>
    setLocaleState((prev) => {
      const next: Locale = prev === "ar" ? "en" : "ar";
      syncNotificationLanguage(next);
      return next;
    });
  const setLocale = (loc: Locale) => {
    setLocaleState(loc);
    syncNotificationLanguage(loc);
  };

  return (
    <LocaleContext.Provider
      value={{ locale, isRtl: locale === "ar", toggleLocale, setLocale }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}
