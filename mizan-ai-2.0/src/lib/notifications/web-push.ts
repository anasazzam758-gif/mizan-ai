import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";
import { getEnvClean } from "@/lib/security/env";

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface SafePushPayload {
  title: string;
  body: string;
  url: string;
  category: string;
  notificationId?: string;
  lang?: "ar" | "en";
  dir?: "rtl" | "ltr";
  tag?: string;
}

export interface PushDeliveryOutcome {
  ok: boolean;
  statusCode: number;
  expired: boolean; // true on 404 or 410 (subscription gone -> mark inactive/expired)
  error?: string;
  attempts: number;
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(str: string): Buffer {
  const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, "base64");
}

/**
 * Validates that a Web Push endpoint is HTTPS and NOT a local/private SSRF target.
 */
export function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^169\.254\./.test(host) ||
      host === "::1" ||
      host.startsWith("[::1]")
    ) {
      return false;
    }
    return endpoint.length <= 1024;
  } catch {
    return false;
  }
}

export function getVapidConfig(): {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
} {
  const publicKey = getEnvClean("VAPID_PUBLIC_KEY") || getEnvClean("NEXT_PUBLIC_VAPID_PUBLIC_KEY") || null;
  const privateKey = getEnvClean("VAPID_PRIVATE_KEY") || null;
  const subject = getEnvClean("VAPID_SUBJECT") || "mailto:support@mizanak.app";
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject,
  };
}

/**
 * Builds an RFC 8292 VAPID ES256 JWT Authorization header using Node's native crypto.
 * Accepts raw URL-safe base64 32-byte private key + 65-byte uncompressed public key.
 */
export function buildVapidAuthHeader(params: {
  audience: string;
  subject: string;
  publicKeyB64Url: string;
  privateKeyB64Url: string;
  expirationSec?: number;
}): { authorization: string } {
  const pubBytes = base64UrlDecode(params.publicKeyB64Url);
  const privBytes = base64UrlDecode(params.privateKeyB64Url);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error("Invalid VAPID public key format (expected 65-byte uncompressed P-256).");
  }
  if (privBytes.length !== 32) {
    throw new Error("Invalid VAPID private key format (expected 32-byte P-256 scalar).");
  }

  const x = base64UrlEncode(pubBytes.subarray(1, 33));
  const y = base64UrlEncode(pubBytes.subarray(33, 65));
  const d = base64UrlEncode(privBytes);

  const privateKeyObj = createPrivateKey({
    key: { kty: "EC", crv: "P-256", x, y, d },
    format: "jwk",
  });

  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + (params.expirationSec ?? 12 * 3600);
  const claims = base64UrlEncode(
    Buffer.from(
      JSON.stringify({
        aud: params.audience,
        exp,
        sub: params.subject,
      })
    )
  );
  const signingInput = `${header}.${claims}`;
  const sig = sign("sha256", Buffer.from(signingInput), {
    key: privateKeyObj,
    dsaEncoding: "ieee-p1363",
  });
  const jwt = `${signingInput}.${base64UrlEncode(sig)}`;
  return {
    authorization: `vapid t=${jwt}, k=${params.publicKeyB64Url}`,
  };
}

/**
 * Encrypts a push payload according to RFC 8291 (aes128gcm content encoding)
 * using Node.js native ECDH(prime256v1) + HKDF-SHA256 + AES-128-GCM.
 */
export function encryptWebPushPayload(
  payloadText: string,
  keys: { p256dh: string; auth: string }
): Buffer {
  const clientPublicKey = base64UrlDecode(keys.p256dh);
  const authSecret = base64UrlDecode(keys.auth);

  if (clientPublicKey.length !== 65 || clientPublicKey[0] !== 0x04) {
    throw new Error("Invalid subscription p256dh key.");
  }
  if (authSecret.length !== 16) {
    throw new Error("Invalid subscription auth secret.");
  }

  const serverEcdh = createECDH("prime256v1");
  serverEcdh.generateKeys();
  const serverPublicKey = serverEcdh.getPublicKey(); // 65 bytes uncompressed
  const sharedSecret = serverEcdh.computeSecret(clientPublicKey); // 32 bytes

  const salt = randomBytes(16);

  // IKM = HKDF(salt=auth_secret, ikm=ecdh_secret, info="WebPush: info\0" || ua_public || as_public, len=32)
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    clientPublicKey,
    serverPublicKey,
  ]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));

  // CEK & Nonce derived from IKM with random salt
  const cek = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16)
  );
  const nonce = Buffer.from(
    hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12)
  );

  // RFC 8291 record plaintext: payload || 0x02 (final delimiter)
  const plaintext = Buffer.concat([Buffer.from(payloadText, "utf8"), Buffer.from([0x02])]);

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag(); // 16 bytes

  // RFC 8188 header: salt(16) || rs(4, uint32be=4096) || idlen(1=65) || keyid(65)
  const rsBuf = Buffer.alloc(4);
  rsBuf.writeUInt32BE(4096, 0);
  const header = Buffer.concat([salt, rsBuf, Buffer.from([serverPublicKey.length]), serverPublicKey]);

  return Buffer.concat([header, encrypted, authTag]);
}

/**
 * Sends a standards-compliant encrypted Web Push notification with bounded retry (max 2 attempts).
 * Automatically flags HTTP 404 / 410 as expired so the caller can deactivate/clean up the subscription.
 */
export async function sendWebPushNotification(
  subscription: PushSubscriptionInput,
  payload: SafePushPayload,
  options?: {
    ttlSeconds?: number;
    maxAttempts?: number;
    fetchFn?: typeof fetch;
    vapidOverride?: { publicKey: string; privateKey: string; subject: string };
  }
): Promise<PushDeliveryOutcome> {
  if (!isValidPushEndpoint(subscription.endpoint)) {
    return {
      ok: false,
      statusCode: 400,
      expired: true,
      error: "Invalid or disallowed push endpoint URL.",
      attempts: 0,
    };
  }

  const vapid = options?.vapidOverride ?? getVapidConfig();
  if (!vapid.publicKey || !vapid.privateKey) {
    return {
      ok: false,
      statusCode: 503,
      expired: false,
      error: "VAPID keys are not configured on the server.",
      attempts: 0,
    };
  }

  const endpointUrl = new URL(subscription.endpoint);
  const audience = endpointUrl.origin;

  let encryptedBody: Buffer;
  let authorization: string;
  try {
    encryptedBody = encryptWebPushPayload(JSON.stringify(payload), subscription.keys);
    authorization = buildVapidAuthHeader({
      audience,
      subject: vapid.subject,
      publicKeyB64Url: vapid.publicKey,
      privateKeyB64Url: vapid.privateKey,
    }).authorization;
  } catch (err) {
    return {
      ok: false,
      statusCode: 400,
      expired: false,
      error: err instanceof Error ? err.message : "Push encryption/VAPID signing error.",
      attempts: 0,
    };
  }

  const fetchImpl = options?.fetchFn ?? fetch;
  const maxAttempts = Math.min(3, Math.max(1, options?.maxAttempts ?? 2));
  const ttl = Math.max(60, Math.min(86400, options?.ttlSeconds ?? 3600));

  let lastStatus = 0;
  let lastErr = "Push delivery failed.";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetchImpl(subscription.endpoint, {
        method: "POST",
        headers: {
          Authorization: authorization,
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
          TTL: String(ttl),
          Urgency: "normal",
        },
        body: new Uint8Array(encryptedBody),
        signal: controller.signal,
      });
      clearTimeout(timer);
      lastStatus = res.status;

      if (res.status >= 200 && res.status < 300) {
        return { ok: true, statusCode: res.status, expired: false, attempts: attempt };
      }

      if (res.status === 404 || res.status === 410) {
        return {
          ok: false,
          statusCode: res.status,
          expired: true,
          error: "Push subscription has expired or was revoked.",
          attempts: attempt,
        };
      }

      lastErr = `Push service responded with HTTP ${res.status}`;
      // Retry only on transient 429 or 5xx
      if (res.status !== 429 && res.status < 500) {
        return { ok: false, statusCode: res.status, expired: false, error: lastErr, attempts: attempt };
      }
    } catch (err) {
      clearTimeout(timer);
      lastStatus = 0;
      lastErr = err instanceof Error ? err.message : "Network error sending push.";
    }
  }

  return {
    ok: false,
    statusCode: lastStatus,
    expired: false,
    error: lastErr,
    attempts: maxAttempts,
  };
}
