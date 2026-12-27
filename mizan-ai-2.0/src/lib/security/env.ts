export function getEnvClean(key: string): string {
  return (process.env[key] || "").trim().replace(/^["']|["']$/g, "");
}

export function getAppOrigin(req: Request): { origin: string; isLocal: boolean } {
  const rawHost =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    "localhost:3000";
  const host = rawHost.split(",")[0].trim();
  const isLocal = host.includes("localhost") || host.includes("127.0.0.1");
  return {
    origin: `${isLocal ? "http" : "https"}://${host}`,
    isLocal,
  };
}
