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
    const fadeTimer = setTimeout(() => {
      setFading(true);
      sessionStorage.setItem("mizan_splash_seen", "1");
    }, 900);
    const hideTimer = setTimeout(() => setVisible(false), 1250);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white transition-opacity duration-300 ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center gap-4">
        <MizanLogo size={64} className="shadow-lg rounded-2xl animate-pulse" />
        <div className="text-center">
          <p className="text-2xl font-extrabold tracking-tight text-dark-green">
            ميزانك <span className="text-accent-orange">AI</span>
          </p>
          <p className="mt-1 text-xs font-medium text-dark-green/75">
            Mizanak — AI Nutrition Coach
          </p>
        </div>
        <div className="mt-1 h-1.5 w-36 overflow-hidden rounded-full bg-off-white border border-border-warm">
          <div className="h-full w-full animate-pulse rounded-full bg-accent-orange" />
        </div>
      </div>
    </div>
  );
}
