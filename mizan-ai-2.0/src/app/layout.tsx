import type { Metadata } from "next";
import "./globals.css";
import NextTopLoader from "nextjs-toploader";
import { LocaleProvider } from "@/lib/i18n/LocaleContext";
import { SplashScreen } from "@/components/SplashScreen";

const appUrl =
  (process.env.NEXT_PUBLIC_APP_URL || "https://mizan-ai.app")
    .trim()
    .replace(/^["']|["']$/g, "");

let metadataBase: URL;
try {
  metadataBase = new URL(new URL(appUrl).origin);
} catch {
  metadataBase = new URL("https://mizan-ai.app");
}

export const metadata: Metadata = {
  metadataBase,
  title: {
    default: "ميزان | Mizan AI — مساعد التغذية الذكي",
    template: "%s | ميزان Mizan AI",
  },
  description:
    "منصة ميزان للتغذية الذكية: محادثة مباشرة مع مساعد التغذية، حساب السعرات والماكروز من قاعدة بيانات حقيقية للأطعمة العربية واللبنانية والفلسطينية، ومتابعة يومية لهدفك.",
  alternates: {
    canonical: "/",
    languages: {
      ar: "/",
      en: "/",
    },
  },
  openGraph: {
    type: "website",
    locale: "ar_LB",
    alternateLocale: ["en_US"],
    url: "/",
    siteName: "ميزان | Mizan AI",
    title: "ميزان | Mizan AI — مساعد التغذية الذكي",
    description:
      "احسب السعرات والماكروز بدقة من قاعدة بيانات حقيقية وتابع وجباتك اليومية بسهولة مع مساعد ميزان الذكي.",
  },
  twitter: {
    card: "summary_large_image",
    title: "ميزان | Mizan AI — مساعد التغذية الذكي",
    description:
      "مساعد تغذية ذكي باللغة العربية والإنجليزية لحساب السعرات والماكروز وتسجيل الوجبات اليومية.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Mizan AI — ميزان",
  applicationCategory: "HealthApplication",
  operatingSystem: "Web",
  inLanguage: ["ar", "en"],
  url: metadataBase.toString(),
  description:
    "AI-powered bilingual Arabic/English nutrition assistant grounded in a verified food database.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-white text-dark-green antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <NextTopLoader color="#C2410C" height={3} showSpinner={false} />
        <SplashScreen />
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
