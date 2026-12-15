import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { creditReceiptsEnabled, emailReceiptsEnabled } from "@/lib/confirmations";
import { buildReceiptEmail } from "@/lib/email";
import { creditConfirmationText } from "@/lib/sms";

describe("receipt defaults", () => {
  it("turns SMS credit receipts on for paid plans and off for Free", () => {
    expect(creditReceiptsEnabled({ plan: "FREE" })).toBe(false);
    expect(creditReceiptsEnabled({ plan: "STARTER" })).toBe(true);
    expect(creditReceiptsEnabled({ plan: "FREE", sendCreditConfirmations: true })).toBe(true);
    expect(creditReceiptsEnabled({ plan: "PRO", sendCreditConfirmations: false })).toBe(false);
  });

  it("turns email receipts on for Pro and Enterprise only", () => {
    expect(emailReceiptsEnabled({ plan: "STARTER" })).toBe(false);
    expect(emailReceiptsEnabled({ plan: "PRO" })).toBe(true);
    expect(emailReceiptsEnabled({ plan: "ENTERPRISE" })).toBe(true);
    expect(emailReceiptsEnabled({ plan: "PRO", sendEmailReceipts: false })).toBe(false);
  });
});

describe("receipt content", () => {
  it("writes a Swahili credit receipt with amount, balance and reference", () => {
    const text = creditConfirmationText("SW", "Kelvin Shop", "Neema", 12_000, 17_000, "CR-1");
    expect(text).toContain("12,000");
    expect(text).toContain("17,000");
    expect(text).toContain("CR-1");
    expect(text).toContain("tumerekodi deni");
  });

  it("writes a professional payment receipt email", () => {
    const email = buildReceiptEmail({
      kind: "PAYMENT_RECEIPT",
      locale: "EN",
      businessName: "Kelvin Shop",
      customerName: "Neema",
      amountTzs: 5_000,
      balanceTzs: 12_000,
      reference: "PM-9",
      occurredAt: new Date("2026-12-15T00:00:00Z"),
    });
    expect(email.subject).toContain("Payment receipt");
    expect(email.subject).toContain("5,000");
    expect(email.text).toContain("12,000");
    expect(email.text).toContain("PM-9");
    expect(email.html).toContain("Neema");
  });
});
