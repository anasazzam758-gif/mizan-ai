import type { MetadataRoute } from "next";

function getSafeBaseOrigin(): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL || "https://mizan-ai.app")
    .trim()
    .replace(/^["']|["']$/g, "");
  try {
    return new URL(raw).origin;
  } catch {
    return "https://mizan-ai.app";
  }
}

export default function robots(): MetadataRoute.Robots {
  const base = getSafeBaseOrigin();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/foods", "/ai-assistant"],
        disallow: ["/admin", "/profile", "/sign-in", "/sign-up", "/api/"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
