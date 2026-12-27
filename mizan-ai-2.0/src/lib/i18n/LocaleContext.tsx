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

  const toggleLocale = () => setLocaleState((prev) => (prev === "ar" ? "en" : "ar"));
  const setLocale = (loc: Locale) => setLocaleState(loc);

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
