import { createECDH, randomBytes } from "node:crypto";

function toBase64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();

const publicKey = toBase64Url(ecdh.getPublicKey()); // 65-byte uncompressed P-256
const privateKey = toBase64Url(ecdh.getPrivateKey()); // 32-byte scalar
const cronSecret = randomBytes(24).toString("hex");

console.log("# Paste these lines into .env.staging.local (for local testing) and Vercel Environment Variables (for Production):");
console.log(`VAPID_PUBLIC_KEY="${publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${privateKey}"`);
console.log(`VAPID_SUBJECT="mailto:support@mizanak.app"`);
console.log(`CRON_SECRET="${cronSecret}"`);
