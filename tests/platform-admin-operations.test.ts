import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const model = () => ({
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    upsert: vi.fn(),
    create: vi.fn(),
  });
  const db = {
    business: model(),
    billingPayment: model(),
    userSession: model(),
    user: model(),
    emailSetting: model(),
    emailReminder: model(),
    paymentGatewaySetting: model(),
    $transaction: vi.fn(),
  };
  return {
    db,
    redirect: vi.fn((path: string) => {
      throw new Error("REDIRECT:" + path);
    }),
    assertSameOrigin: vi.fn(),
    getAdminActor: vi.fn(),
    hasRecentAdminStepUp: vi.fn(),
    recordAdminAccessDenied: vi.fn(),
    adminRequestMeta: vi.fn(async () => ({})),
    writeAdminAudit: vi.fn(),
    applyPaidBilling: vi.fn(),
    encryptSecret: vi.fn((value: string) => `enc:${value}`),
    sendEmail: vi.fn(),
    smsSend: vi.fn(),
    reverseKredooReferral: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/csrf", () => ({ assertSameOrigin: mocks.assertSameOrigin }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/lib/billing", () => ({ applyPaidBilling: mocks.applyPaidBilling }));
vi.mock("@/lib/crypto", () => ({ encryptSecret: mocks.encryptSecret }));
vi.mock("@/lib/email", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/sms", () => ({
  getSmsProvider: () => ({ send: mocks.smsSend }),
}));
vi.mock("@/lib/referrals/kredoo", () => ({
  reverseKredooReferral: mocks.reverseKredooReferral,
}));
vi.mock("@/lib/admin/auth", () => ({
  getAdminActor: mocks.getAdminActor,
  hasRecentAdminStepUp: mocks.hasRecentAdminStepUp,
  recordAdminAccessDenied: mocks.recordAdminAccessDenied,
}));
vi.mock("@/lib/admin/audit", () => ({
  adminRequestMeta: mocks.adminRequestMeta,
  writeAdminAudit: mocks.writeAdminAudit,
}));

import {
  addSmsCreditsAction,
  confirmBillingPaymentAction,
  deletePaymentAction,
  saveEmailSettingsAction,
  savePaymentGatewayAction,
  setBusinessAccessAction,
  setBusinessPlanAction,
} from "@/app/platform-admin/operations-actions";

const businessId = "11111111-1111-4111-8111-111111111111";
const paymentId = "22222222-2222-4222-8222-222222222222";

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

function ownerActor() {
  return {
    id: "admin-1",
    email: "owner@example.test",
    name: "Owner",
    role: "PLATFORM_OWNER",
    sessionId: "session-1",
    timezone: "Africa/Dar_es_Salaam",
    mfaEnabled: true,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.db.$transaction.mockImplementation(async (callback: (tx: unknown) => unknown) =>
    callback(mocks.db),
  );
  mocks.getAdminActor.mockResolvedValue(ownerActor());
  mocks.hasRecentAdminStepUp.mockResolvedValue(true);
  mocks.applyPaidBilling.mockResolvedValue(undefined);
  mocks.encryptSecret.mockImplementation((value: string) => `enc:${value}`);
  mocks.sendEmail.mockResolvedValue(undefined);
  mocks.smsSend.mockResolvedValue(undefined);
  mocks.reverseKredooReferral.mockResolvedValue(true);
  mocks.assertSameOrigin.mockResolvedValue(undefined);
});

describe("admin business operations", () => {
  it("changes a plan through the existing fields and audits it", async () => {
    mocks.db.business.findUnique.mockResolvedValue({ id: businessId, plan: "FREE" });
    await expect(setBusinessPlanAction(form({ businessId, plan: "PRO" }))).rejects.toThrow(
      `REDIRECT:/platform-admin/businesses/${businessId}?op=planUpdated`,
    );
    expect(mocks.db.business.update).toHaveBeenCalledWith({
      where: { id: businessId },
      data: expect.objectContaining({
        plan: "PRO",
        smsCredits: { increment: 300 },
        planRenewsAt: expect.any(Date),
        renewalReminder7At: null,
        renewalReminder1At: null,
        planDowngradedAt: null,
      }),
    });
    expect(mocks.writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "BUSINESS_PLAN_CHANGED",
        targetType: "business",
        targetId: businessId,
        after: { plan: "PRO", creditsGranted: 300 },
      }),
    );
  });

  it("blocks mutations without a recent password step-up or permission", async () => {
    mocks.hasRecentAdminStepUp.mockResolvedValue(false);
    await expect(setBusinessPlanAction(form({ businessId, plan: "PRO" }))).rejects.toThrow(
      `REDIRECT:/platform-admin/businesses/${businessId}?error=stepup`,
    );
    expect(mocks.db.business.update).not.toHaveBeenCalled();

    mocks.hasRecentAdminStepUp.mockResolvedValue(true);
    mocks.getAdminActor.mockResolvedValue({ ...ownerActor(), role: "SUPPORT_AGENT" });
    await expect(setBusinessPlanAction(form({ businessId, plan: "PRO" }))).rejects.toThrow(
      `REDIRECT:/platform-admin/businesses/${businessId}?error=permission`,
    );
    expect(mocks.recordAdminAccessDenied).toHaveBeenCalled();
    expect(mocks.db.business.update).not.toHaveBeenCalled();
  });

  it("suspends a business and revokes every tenant session", async () => {
    mocks.db.business.findUnique.mockResolvedValue({ id: businessId, businessName: "Duka" });
    await expect(setBusinessAccessAction(form({ businessId, active: "false" }))).rejects.toThrow(
      `REDIRECT:/platform-admin/businesses/${businessId}?op=suspended`,
    );
    expect(mocks.db.business.update).toHaveBeenCalledWith({
      where: { id: businessId },
      data: { active: false },
    });
    expect(mocks.db.userSession.updateMany).toHaveBeenCalledWith({
      where: { user: { businessId }, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(mocks.writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "BUSINESS_ACCESS_SUSPENDED", targetId: businessId }),
    );
  });

  it("grants SMS credits with validation", async () => {
    await expect(addSmsCreditsAction(form({ businessId, credits: "50" }))).rejects.toThrow(
      `REDIRECT:/platform-admin/businesses/${businessId}?op=creditsAdded`,
    );
    expect(mocks.db.business.update).toHaveBeenCalledWith({
      where: { id: businessId },
      data: { smsCredits: { increment: 50 } },
    });
    expect(mocks.writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "SMS_CREDITS_GRANTED", after: { credits: 50 } }),
    );

    await expect(addSmsCreditsAction(form({ businessId, credits: "0" }))).rejects.toThrow(
      `REDIRECT:/platform-admin/businesses/${businessId}?error=credits`,
    );
  });
});

describe("admin payment actions", () => {
  it("confirms a pending payment through applyPaidBilling", async () => {
    mocks.db.billingPayment.findUnique.mockResolvedValue({
      id: paymentId,
      status: "PENDING",
      amountTzs: 8000,
      purpose: "SUBSCRIPTION",
    });
    await expect(confirmBillingPaymentAction(form({ paymentId }))).rejects.toThrow(
      "REDIRECT:/platform-admin/billing?op=paymentConfirmed",
    );
    expect(mocks.applyPaidBilling).toHaveBeenCalledWith(paymentId);
    expect(mocks.writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "BILLING_PAYMENT_CONFIRMED", targetId: paymentId }),
    );
  });

  it("refuses to delete a paid payment", async () => {
    mocks.db.billingPayment.findUnique.mockResolvedValue({
      id: paymentId,
      status: "PAID",
      amountTzs: 8000,
      businessId,
    });
    await expect(deletePaymentAction(form({ paymentId }))).rejects.toThrow(
      "REDIRECT:/platform-admin/billing?error=cannot",
    );
    expect(mocks.db.billingPayment.delete).not.toHaveBeenCalled();
  });
});

describe("admin integration settings", () => {
  it("saves the Postmark email provider with an encrypted key", async () => {
    await expect(
      saveEmailSettingsAction(
        form({
          provider: "postmark",
          fromAddress: "reminders@mail.avast.co.tz",
          fromName: "KREDOO",
          apiKey: "pm-secret",
        }),
      ),
    ).rejects.toThrow("REDIRECT:/platform-admin/email?op=saved");
    const data = mocks.db.emailSetting.upsert.mock.calls[0][0];
    expect(data.update).toMatchObject({
      provider: "postmark",
      apiKeyEncrypted: "enc:pm-secret",
    });
    expect(mocks.writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "EMAIL_SETTINGS_UPDATED",
        after: { provider: "postmark", keyChanged: true },
      }),
    );
  });

  it("validates the payment gateway URL and stores encrypted credentials", async () => {
    await expect(
      savePaymentGatewayAction(
        form({
          provider: "palmpesa",
          baseUrl: "http://insecure.example",
        }),
      ),
    ).rejects.toThrow("REDIRECT:/platform-admin/payments?error=url");

    await expect(
      savePaymentGatewayAction(
        form({
          provider: "palmpesa",
          baseUrl: "https://palmpesa.example",
          apiToken: "token",
          signingSecret: "secret",
        }),
      ),
    ).rejects.toThrow("REDIRECT:/platform-admin/payments?op=saved");
    expect(mocks.db.paymentGatewaySetting.upsert).toHaveBeenCalled();
    expect(mocks.writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PAYMENT_GATEWAY_UPDATED",
        after: { provider: "palmpesa", tokenChanged: true, signingChanged: true },
      }),
    );
  });
});
