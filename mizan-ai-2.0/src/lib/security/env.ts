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

function getConfiguredOrigin(): string | null {
  const configured = getEnvClean("NEXT_PUBLIC_APP_URL");
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.protocol === "http:" || u.protocol === "https:") {
        return u.origin;
      }
    } catch {
      // ignore invalid env value
    }
  }
  const vercelUrl = getEnvClean("VERCEL_URL");
  if (vercelUrl) {
    try {
      const u = new URL(vercelUrl.startsWith("http") ? vercelUrl : `https://${vercelUrl}`);
      return u.origin;
    } catch {
      // ignore
    }
  }
  return null;
}

function isLocalHost(host: string): boolean {
  const hostname = host.split(":")[0].toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/**
 * Resolves the canonical trusted application origin without blindly trusting
 * attacker-controlled Host / X-Forwarded-Host headers (prevents Host Header
 * Injection, Open Redirect in OAuth, and CSRF origin bypass).
 */
export function getAppOrigin(req: Request): { origin: string; isLocal: boolean } {
  const configuredOrigin = getConfiguredOrigin();
  const allowedHosts = new Set<string>();

  if (configuredOrigin) {
    try {
      allowedHosts.add(new URL(configuredOrigin).host.toLowerCase());
    } catch {
      // ignore
    }
  }

  const extraHosts = getEnvClean("ALLOWED_APP_HOSTS");
  if (extraHosts) {
    for (const h of extraHosts.split(",")) {
      const clean = extractSafeHost(h);
      if (clean) allowedHosts.add(clean);
    }
  }

  const forwardedHost = extractSafeHost(req.headers.get("x-forwarded-host"));
  const headerHost = extractSafeHost(req.headers.get("host"));
  const candidateHost = forwardedHost || headerHost;

  if (candidateHost) {
    if (isLocalHost(candidateHost)) {
      return { origin: `http://${candidateHost}`, isLocal: true };
    }
    if (allowedHosts.size > 0 && allowedHosts.has(candidateHost)) {
      return { origin: `https://${candidateHost}`, isLocal: false };
    }
    // If no configured origin exists (e.g., preview/test without NEXT_PUBLIC_APP_URL),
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
