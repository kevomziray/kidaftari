import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    smsMessage: { findFirst: vi.fn(), update: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

import { GET as health } from "@/app/api/health/route";
import { POST as callback } from "@/app/api/sms/callback/route";
import { prisma } from "@/lib/prisma";

const callbackToken = "test-callback-token-please-change";

function post(body: unknown) {
  return new Request("http://localhost:3000/api/sms/callback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.NEXTSMS_CALLBACK_TOKEN = callbackToken;
  vi.mocked(prisma.smsMessage.findFirst).mockResolvedValue({ id: "sms-1" } as never);
  vi.mocked(prisma.smsMessage.update).mockResolvedValue({} as never);
});

afterEach(() => {
  delete process.env.NEXTSMS_CALLBACK_TOKEN;
});

describe("NextSMS delivery callback", () => {
  it("is disabled when no callback token is configured", async () => {
    delete process.env.NEXTSMS_CALLBACK_TOKEN;
    const response = await callback(
      post({ token: callbackToken, messageId: "1", status: "DELIVERED" }),
    );
    expect(response.status).toBe(503);
  });

  it("rejects a wrong or missing token", async () => {
    for (const body of [
      { token: "wrong-token", messageId: "1", status: "DELIVERED" },
      { messageId: "1", status: "DELIVERED" },
    ]) {
      const response = await callback(post(body));
      expect(response.status).toBe(401);
    }
    expect(prisma.smsMessage.update).not.toHaveBeenCalled();
  });

  it("marks a delivered message DELIVERED", async () => {
    const response = await callback(
      post({ token: callbackToken, messageId: "389729191752376950", status: "DELIVERED" }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, delivered: true });
    expect(prisma.smsMessage.findFirst).toHaveBeenCalledWith({
      where: { providerMessageId: "389729191752376950" },
      select: { id: true },
    });
    expect(prisma.smsMessage.update).toHaveBeenCalledWith({
      where: { id: "sms-1" },
      data: { status: "DELIVERED", failureReason: null },
    });
  });

  it("records a failure with the provider status", async () => {
    await callback(post({ token: callbackToken, messageId: "42", status: "UNDELIVERABLE" }));
    expect(prisma.smsMessage.update).toHaveBeenCalledWith({
      where: { id: "sms-1" },
      data: { status: "FAILED", failureReason: "NextSMS reported UNDELIVERABLE." },
    });
  });

  it("ignores intermediate statuses and unknown message ids without erroring", async () => {
    await callback(post({ token: callbackToken, messageId: "42", status: "SENT" }));
    expect(prisma.smsMessage.update).not.toHaveBeenCalled();

    vi.mocked(prisma.smsMessage.findFirst).mockResolvedValue(null);
    const response = await callback(
      post({ token: callbackToken, messageId: "not-ours", status: "DELIVERED" }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, ignored: true });
  });

  it("rejects malformed bodies", async () => {
    const response = await callback(
      new Request("http://localhost:3000/api/sms/callback", { method: "POST", body: "not json" }),
    );
    expect(response.status).toBe(400);
  });
});

describe("health endpoint", () => {
  it("reports ok when the database answers", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ "?column?": 1 }] as never);
    const response = await health();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", database: "up" });
  });

  it("reports degraded when the database fails", async () => {
    vi.mocked(prisma.$queryRaw).mockRejectedValue(new Error("connection refused"));
    const response = await health();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: "degraded", database: "down" });
  });
});
