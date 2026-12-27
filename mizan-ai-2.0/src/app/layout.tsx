import type { Metadata } from "next";
import "./globals.css";
import NextTopLoader from "nextjs-toploader";
import { LocaleProvider } from "@/lib/i18n/LocaleContext";
import { SplashScreen } from "@/components/SplashScreen";

export const metadata: Metadata = {
  title: "ميزان | Mizan AI — مساعد التغذية الذكي",
  description:
    "منصة ميزان للتغذية الذكية: محادثة مباشرة مع مساعد التغذية، حساب السعرات والماكروز من قاعدة بيانات حقيقية، ومتابعة يومية لهدفك.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-white text-dark-green antialiased">
        <NextTopLoader color="#F97316" height={3} showSpinner={false} />
        <SplashScreen />
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
