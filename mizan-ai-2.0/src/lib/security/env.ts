export function getEnvClean(key: string): string {
  return (process.env[key] || "").trim().replace(/^["']|["']$/g, "");
}

const VALID_HOST_REGEX = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

function extractSafeHost(raw: string | null): string | null {
  if (!raw) return null;
  const first = raw.split(",")[0].trim();
  if (!first || first.length > 253) return null;
  if (!VALID_HOST_REGEX.test(first)) return null;
  return first.toLowerCase();
}

function isLocalHost(host: string): boolean {
  const hostname = host.split(":")[0].toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function parseTrustedOrigin(raw: string, defaultProtocol: "https:" | "http:" = "https:"): string | null {
  if (!raw) return null;
  try {
    const withProto = raw.startsWith("http://") || raw.startsWith("https://")
      ? raw
      : `${defaultProtocol}//${raw}`;
    const u = new URL(withProto);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.origin;
    }
  } catch {
    // ignore invalid env value
  }
  return null;
}

function getConfiguredOrigins(): { primary: string | null; allHosts: Set<string> } {
  const onVercel = getEnvClean("VERCEL") === "1";
  const allHosts = new Set<string>();
  let primary: string | null = null;

  const addOrigin = (origin: string | null, canBePrimary: boolean) => {
    if (!origin) return;
    try {
      const u = new URL(origin);
      const host = u.host.toLowerCase();
      // Never let a misconfigured localhost NEXT_PUBLIC_APP_URL override production Vercel domains
      if (onVercel && isLocalHost(host)) return;
      allHosts.add(host);
      if (canBePrimary && !primary) {
        primary = origin;
      }
    } catch {
      // ignore
    }
  };

  // 1. Explicit app URL (highest priority when valid and non-localhost on Vercel)
  addOrigin(parseTrustedOrigin(getEnvClean("NEXT_PUBLIC_APP_URL")), true);

  // 2. Vercel platform-provided trusted domains for this project (cannot be spoofed by client)
  addOrigin(parseTrustedOrigin(getEnvClean("VERCEL_PROJECT_PRODUCTION_URL")), true);
  addOrigin(parseTrustedOrigin(getEnvClean("VERCEL_BRANCH_URL")), false);
  addOrigin(parseTrustedOrigin(getEnvClean("VERCEL_URL")), true);

  // 3. Optional extra allowed hosts
  const extraHosts = getEnvClean("ALLOWED_APP_HOSTS");
  if (extraHosts) {
    for (const h of extraHosts.split(",")) {
      const clean = extractSafeHost(h);
      if (clean) allHosts.add(clean);
    }
  }

  return { primary, allHosts };
}

/**
 * Resolves the canonical trusted application origin without blindly trusting
 * attacker-controlled Host / X-Forwarded-Host headers (prevents Host Header
 * Injection, Open Redirect in OAuth, and CSRF origin bypass).
 */
export function getAppOrigin(req: Request): { origin: string; isLocal: boolean } {
  const { primary: configuredOrigin, allHosts: allowedHosts } = getConfiguredOrigins();

  const forwardedHost = extractSafeHost(req.headers.get("x-forwarded-host"));
  const headerHost = extractSafeHost(req.headers.get("host"));
  const candidateHost = forwardedHost || headerHost;

  if (candidateHost) {
    if (isLocalHost(candidateHost) && getEnvClean("VERCEL") !== "1") {
      return { origin: `http://${candidateHost}`, isLocal: true };
    }
    if (allowedHosts.size > 0 && allowedHosts.has(candidateHost)) {
      return { origin: `https://${candidateHost}`, isLocal: false };
    }
    // If no configured origin exists (e.g., isolated preview/test without env vars),
    // use validated `host` header only (never untrusted x-forwarded-host alone).
    if (allowedHosts.size === 0 && headerHost) {
      const local = isLocalHost(headerHost);
      return { origin: `${local ? "http" : "https"}://${headerHost}`, isLocal: local };
    }
  }

  if (configuredOrigin) {
    const u = new URL(configuredOrigin);
    return { origin: configuredOrigin, isLocal: isLocalHost(u.host) };
  }

  return { origin: "http://localhost:3000", isLocal: true };
}
