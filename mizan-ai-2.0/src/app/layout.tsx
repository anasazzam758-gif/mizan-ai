import type { Metadata, Viewport } from "next";
import { Cairo, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import NextTopLoader from "nextjs-toploader";
import { LocaleProvider } from "@/lib/i18n/LocaleContext";
import { SplashScreen } from "@/components/SplashScreen";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-cairo",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1B4332",
  colorScheme: "light",
};

export const metadata: Metadata = {
  metadataBase,
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ميزانك",
  },
  title: {
    default: "ميزانك | Mizanak AI — مساعد التغذية الذكي",
    template: "%s | ميزانك Mizanak AI",
  },
  description:
    "منصة ميزانك للتغذية الذكية: محادثة مباشرة مع مساعد التغذية، حساب السعرات والماكروز من قاعدة بيانات حقيقية للأطعمة العربية واللبنانية والفلسطينية، ومتابعة يومية لهدفك.",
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
    siteName: "ميزانك | Mizanak AI",
    title: "ميزانك | Mizanak AI — مساعد التغذية الذكي",
    description:
      "احسب السعرات والماكروز بدقة من قاعدة بيانات حقيقية وتابع وجباتك اليومية بسهولة مع مساعد ميزانك الذكي.",
  },
  twitter: {
    card: "summary_large_image",
    title: "ميزانك | Mizanak AI — مساعد التغذية الذكي",
    description:
      "مساعد تغذية ذكي باللغة العربية والإنجليزية لحساب السعرات والماكروز وتسجيل الوجبات اليومية.",
  },
  robots: {
    index: true,
    follow: true,
  },
  other: {
    "supported-color-schemes": "light",
    "darkreader-lock": "true",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Mizanak AI — ميزانك",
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
    <html lang="ar" dir="rtl" className={`${cairo.variable} ${jakarta.variable}`}>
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
