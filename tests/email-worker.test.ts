import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    emailReminder: { findMany: vi.fn(), update: vi.fn() },
    business: { findUnique: vi.fn() },
    customer: { findUnique: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));
vi.mock("@/lib/sms", () => ({ getSmsProvider: vi.fn() }));
vi.mock("@/server/finance", () => ({ getCustomerBalanceForBusiness: vi.fn() }));
vi.mock("@/lib/email", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email")>();
  return { ...actual, sendEmail: vi.fn() };
});

import { sendEmail } from "@/lib/email";
import { runEmailWorker, EMAIL_LEAD_MS } from "@/lib/email-worker";
import { getSmsProvider } from "@/lib/sms";
import { prisma } from "@/lib/prisma";
import { getCustomerBalanceForBusiness } from "@/server/finance";

const sendSms = vi.fn();
const NOW = new Date("2026-12-20T09:00:00Z");

function job(overrides: Record<string, unknown> = {}) {
  return {
    id: "job-1",
    businessId: "b1",
    customerId: "c1",
    creditId: "cr1",
    kind: "DUE_TODAY",
    toEmail: "accounts@neema.co.tz",
    subject: "",
    body: "",
    amountTzs: 12000,
    dueDate: new Date("2026-12-20T00:00:00Z"),
    sendAt: new Date(NOW.getTime() + EMAIL_LEAD_MS),
    notifyOwnerAt: null,
    status: "PENDING",
    ...overrides,
  };
}

const business = {
  id: "b1",
  businessName: "Kelvin Shop",
  businessPhone: "+255745114431",
  businessEmail: null,
  plan: "PRO",
  emailRemindersEnabled: true,
  active: true,
};

const customer = {
  id: "c1",
  fullName: "Neema Juma",
  email: "accounts@neema.co.tz",
  emailReminderEnabled: true,
  preferredLanguage: "EN",
  active: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  sendSms.mockResolvedValue({ providerMessageId: "sms-1" });
  vi.mocked(getSmsProvider).mockReturnValue({ name: "MOCK", send: sendSms } as never);
  vi.mocked(prisma.business.findUnique).mockResolvedValue(business as never);
  vi.mocked(prisma.customer.findUnique).mockResolvedValue(customer as never);
  vi.mocked(prisma.user.findMany).mockResolvedValue([
    { phone: "+255745114431", language: "SW" },
  ] as never);
  vi.mocked(getCustomerBalanceForBusiness).mockResolvedValue(12000);
  vi.mocked(prisma.emailReminder.update).mockResolvedValue({} as never);
  vi.mocked(sendEmail).mockResolvedValue({ providerId: "email-1", provider: "resend" });
});

describe("email head-up", () => {
  it("texts the owner 30 minutes before the email and does not send yet", async () => {
    vi.mocked(prisma.emailReminder.findMany).mockResolvedValue([job()] as never);

    const outcome = await runEmailWorker(NOW);

    expect(outcome.notified).toBe(1);
    expect(outcome.sent).toBe(0);
    expect(sendSms).toHaveBeenCalledOnce();
    const text = String(sendSms.mock.calls[0][0].body);
    expect(text).toContain("Neema Juma");
    expect(text).toContain("accounts@neema.co.tz");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(prisma.emailReminder.update).toHaveBeenCalledWith({
      where: { id: "job-1" },
      data: { notifyOwnerAt: expect.any(Date) },
    });
  });

  it("does not text twice for the same job", async () => {
    vi.mocked(prisma.emailReminder.findMany).mockResolvedValue([
      job({ notifyOwnerAt: new Date(NOW.getTime() - 600_000) }),
    ] as never);
    const outcome = await runEmailWorker(NOW);
    expect(outcome.notified).toBe(0);
    expect(sendSms).not.toHaveBeenCalled();
  });
});

describe("email sending", () => {
  it("sends the reminder at the due time before any payment", async () => {
    vi.mocked(prisma.emailReminder.findMany).mockResolvedValue([
      job({
        sendAt: new Date(NOW.getTime() - 1000),
        notifyOwnerAt: new Date(NOW.getTime() - 31 * 60_000),
      }),
    ] as never);

    const outcome = await runEmailWorker(NOW);

    expect(outcome.sent).toBe(1);
    expect(sendEmail).toHaveBeenCalledOnce();
    const message = vi.mocked(sendEmail).mock.calls[0][0];
    expect(message.to).toBe("accounts@neema.co.tz");
    expect(message.text).toContain("12,000");
    expect(prisma.emailReminder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "job-1" },
        data: expect.objectContaining({ status: "SENT", providerId: "email-1" }),
      }),
    );
  });

  it("cancels the email when the customer has paid in the meantime", async () => {
    vi.mocked(prisma.emailReminder.findMany).mockResolvedValue([
      job({
        sendAt: new Date(NOW.getTime() - 1000),
        notifyOwnerAt: new Date(NOW.getTime() - 31 * 60_000),
      }),
    ] as never);
    vi.mocked(getCustomerBalanceForBusiness).mockResolvedValue(0);

    const outcome = await runEmailWorker(NOW);

    expect(outcome.cancelled).toBe(1);
    expect(outcome.sent).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(prisma.emailReminder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "CANCELLED" }) }),
    );
  });

  it("sends a receipt immediately even when reminders are off", async () => {
    vi.mocked(prisma.emailReminder.findMany).mockResolvedValue([
      job({
        kind: "CREDIT_RECEIPT",
        subject: "Credit receipt — TZS 12,000 — Kelvin Shop",
        body: "Receipt body",
        sendAt: new Date(NOW.getTime() - 1000),
        notifyOwnerAt: new Date(NOW.getTime() - 1000),
      }),
    ] as never);
    vi.mocked(prisma.business.findUnique).mockResolvedValue({
      ...business,
      emailRemindersEnabled: false,
      sendEmailReceipts: true,
    } as never);
    vi.mocked(prisma.customer.findUnique).mockResolvedValue({
      ...customer,
      emailReminderEnabled: false,
    } as never);
    vi.mocked(getCustomerBalanceForBusiness).mockResolvedValue(0);

    const outcome = await runEmailWorker(NOW);

    expect(outcome.sent).toBe(1);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "accounts@neema.co.tz",
        subject: expect.stringContaining("Credit receipt"),
      }),
    );
    expect(sendSms).not.toHaveBeenCalled();
  });
  it("cancels when the shop is no longer on Pro or Enterprise", async () => {
    vi.mocked(prisma.emailReminder.findMany).mockResolvedValue([job()] as never);
    vi.mocked(prisma.business.findUnique).mockResolvedValue({
      ...business,
      plan: "STARTER",
    } as never);

    const outcome = await runEmailWorker(NOW);
    expect(outcome.cancelled).toBe(1);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("gives the owner a fresh 30 minutes if the head-up was missed", async () => {
    vi.mocked(prisma.emailReminder.findMany).mockResolvedValue([
      job({ sendAt: new Date(NOW.getTime() - 1000), notifyOwnerAt: null }),
    ] as never);

    const outcome = await runEmailWorker(NOW);

    expect(outcome.notified).toBe(1);
    expect(outcome.sent).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(prisma.emailReminder.update).toHaveBeenCalledWith({
      where: { id: "job-1" },
      data: expect.objectContaining({ sendAt: new Date(NOW.getTime() + EMAIL_LEAD_MS) }),
    });
  });
});
