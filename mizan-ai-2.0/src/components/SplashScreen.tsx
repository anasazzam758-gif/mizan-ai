"use client";

import { useEffect, useState } from "react";
import { MizanLogo } from "./MizanLogo";

export function SplashScreen() {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem("mizan_splash_seen")) {
      setVisible(false);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const fadeDelay = reduced ? 600 : 2900;
    const hideDelay = reduced ? 850 : 3350;

    const fadeTimer = setTimeout(() => {
      setFading(true);
      sessionStorage.setItem("mizan_splash_seen", "1");
    }, fadeDelay);
    const hideTimer = setTimeout(() => setVisible(false), hideDelay);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-white via-[#F4FAF6] to-[#FFF7F0] transition-opacity duration-500 ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center gap-5 px-6">
        <div className="relative">
          <div className="absolute -inset-3 rounded-full bg-primary-green/10 blur-xl" />
          <MizanLogo size={82} className="relative drop-shadow-md" />
        </div>
        <div className="text-center space-y-1.5">
          <p dir="ltr" className="text-3xl font-extrabold tracking-tight text-dark-green">
            Mizanak <span className="text-accent-orange">AI</span>
          </p>
          <p dir="rtl" className="text-sm font-bold text-primary-green">
            ميزانك — مرشدك الغذائي بالذكاء الاصطناعي
          </p>
        </div>
        <div className="mt-1 h-1.5 w-44 overflow-hidden rounded-full bg-white border border-border-warm shadow-inner">
          <div className="h-full w-full origin-left rounded-full bg-gradient-to-r from-primary-green via-emerald-500 to-accent-orange mizan-splash-bar" />
        </div>
      </div>
    </div>
  );
}
