import { getAppOrigin } from "./env";

export function verifySameOrigin(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;

  const originHeader = req.headers.get("origin");
  if (!originHeader) return true; // non-browser or same-origin fetch without origin header

  const { origin } = getAppOrigin(req);
  try {
    const reqOrigin = new URL(originHeader).origin;
    const expectedOrigin = new URL(origin).origin;
    return reqOrigin === expectedOrigin;
  } catch {
    return false;
  }
}
