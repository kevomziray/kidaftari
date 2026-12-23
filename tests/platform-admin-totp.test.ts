import { describe, expect, it } from "vitest";
import {
  formatRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  normalizeRecoveryCode,
  totpCode,
  totpUri,
  verifyTotp,
} from "@/lib/admin/totp";

// RFC 6238 test secret: base32 of "12345678901234567890".
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("admin TOTP", () => {
  it("matches the RFC 6238 SHA-1 vector at T=59 seconds (6 digits)", () => {
    expect(totpCode(RFC_SECRET, 1)).toBe("287082");
    expect(verifyTotp(RFC_SECRET, "287082", 59_000, 0)).toBe(true);
    expect(verifyTotp(RFC_SECRET, "287082", 89_000, 1)).toBe(true);
    expect(verifyTotp(RFC_SECRET, "287082", 149_000, 1)).toBe(false);
    expect(verifyTotp(RFC_SECRET, "000000", 59_000, 0)).toBe(false);
    expect(verifyTotp(null, "287082", 59_000, 0)).toBe(false);
  });

  it("generates random base32 secrets and standard otpauth URIs", () => {
    const first = generateTotpSecret();
    const second = generateTotpSecret();
    expect(first).toMatch(/^[A-Z2-7]{32}$/);
    expect(first).not.toBe(second);
    const uri = totpUri(first, "owner@example.test");
    expect(uri).toContain("otpauth://totp/");
    expect(uri).toContain(`secret=${first}`);
    expect(uri).toContain("issuer=KREDOO");
    expect(uri).toContain("digits=6");
    expect(uri).toContain("period=30");
  });
});

describe("admin MFA recovery codes", () => {
  it("generates unique, grouped codes and hashes them deterministically", () => {
    const codes = generateRecoveryCodes(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
      expect(hashRecoveryCode(code)).toBe(hashRecoveryCode(code.toLowerCase()));
      expect(hashRecoveryCode(code)).toHaveLength(64);
      expect(hashRecoveryCode(code)).not.toContain(code);
    }
    expect(normalizeRecoveryCode("abcd-efgh ijkl mnop")).toBe("ABCDEFGHIJKLMNOP");
    expect(formatRecoveryCode("ABCDEFGHIJKLMNOP")).toBe("ABCD-EFGH-IJKL-MNOP");
  });
});
