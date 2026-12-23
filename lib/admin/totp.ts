import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * TOTP (RFC 6238, SHA-1, 6 digits, 30 seconds) and MFA recovery codes.
 * Kept dependency-free so the admin console can use standard authenticator
 * apps without adding a package.
 */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_PERIOD_MS = 30_000;

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    if (bits > 0) value &= (1 << bits) - 1;
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(value: string): Buffer {
  const clean = value
    .toUpperCase()
    .replace(/=+$/g, "")
    .replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let current = 0;
  const output: number[] = [];
  for (const character of clean) {
    const index = BASE32.indexOf(character);
    if (index === -1) continue;
    current = (current << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((current >>> (bits - 8)) & 0xff);
      bits -= 8;
      if (bits > 0) current &= (1 << bits) - 1;
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret(): string {
  // 160 bits is the RFC 4226 recommendation.
  return base32Encode(randomBytes(20));
}

function hotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  if (!key.length) return "";
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return (binary % 1_000_000).toString().padStart(6, "0");
}

export function totpCode(secret: string, timeStep: number): string {
  return hotp(secret, timeStep);
}

export function verifyTotp(
  secret: string | null | undefined,
  code: string,
  nowMs: number = Date.now(),
  window = 1,
): boolean {
  if (!secret || !/^\d{6}$/.test(code)) return false;
  const step = Math.floor(nowMs / TOTP_PERIOD_MS);
  const supplied = Buffer.from(code);
  for (let offset = -window; offset <= window; offset += 1) {
    const expected = Buffer.from(hotp(secret, step + offset));
    if (expected.length === supplied.length && timingSafeEqual(expected, supplied)) return true;
  }
  return false;
}

export function totpUri(secret: string, accountName: string, issuer = "KREDOO"): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  return (
    `otpauth://totp/${label}?secret=${secret}` +
    `&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`
  );
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(normalizeRecoveryCode(code)).digest("hex");
}

export function formatRecoveryCode(raw: string): string {
  const normalized = normalizeRecoveryCode(raw);
  return normalized.replace(/(.{4})/g, "$1-").replace(/-$/, "");
}

/** 10 high-entropy recovery codes; shown once and stored only as hashes. */
export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => formatRecoveryCode(base32Encode(randomBytes(10))));
}
