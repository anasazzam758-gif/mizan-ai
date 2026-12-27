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

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSafeBaseOrigin();
  const now = new Date();

  return [
    {
      url: `${base}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: `${base}/foods`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${base}/ai-assistant`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ];
}
