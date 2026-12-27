import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return timingSafeEqual(derived, keyBuf);
}

// Precomputed dummy scrypt hash to equalize response latency when an email does not exist
const DUMMY_HASH = hashPassword("MizanDummyConstantTimePassword!2026");

export function verifyPasswordConstantTime(
  password: string,
  storedHash: string | null | undefined
): boolean {
  if (!storedHash) {
    verifyPassword(password, DUMMY_HASH);
    return false;
  }
  return verifyPassword(password, storedHash);
}

export function validatePasswordStrength(password: string): { valid: boolean; reason?: string } {
  if (password.length < 8 || password.length > 100) {
    return { valid: false, reason: "Password must be between 8 and 100 characters." };
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      reason: "Password must include at least one letter and one number.",
    };
  }
  return { valid: true };
}
