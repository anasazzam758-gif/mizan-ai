import { getAppOrigin } from "./env";

export function verifySameOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;

  // Reject explicit cross-site browser requests via Fetch Metadata header
  const fetchSite = (req.headers.get("sec-fetch-site") || "").trim().toLowerCase();
  if (fetchSite === "cross-site") {
    return false;
  }

  const { origin: expectedOrigin } = getAppOrigin(req);

  const originHeader = req.headers.get("origin");
  if (originHeader !== null) {
    // Reject "Origin: null" (sandboxed iframes / redirected cross-origin requests)
    if (!originHeader || originHeader === "null") return false;
    try {
      const reqOrigin = new URL(originHeader).origin;
      return reqOrigin === expectedOrigin;
    } catch {
      return false;
    }
  }

  // Fallback to Referer verification when Origin header is omitted
  const refererHeader = req.headers.get("referer");
  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      return refOrigin === expectedOrigin;
    } catch {
      return false;
    }
  }

  // Non-browser / direct API client with neither Origin nor Referer nor cross-site Fetch Metadata
  return true;
}
