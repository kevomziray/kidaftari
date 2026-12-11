import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { smsMessage: { findFirst: vi.fn(), update: vi.fn() } },
}));

import { syncDeliveryReports } from "@/lib/sms-reports";
import { prisma } from "@/lib/prisma";

const token = "test-nextsms-token";

function report(messageId: string, groupName: string) {
  return { messageId, status: { groupName } };
}

function mockReports(results: unknown[], status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ results }), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.NEXTSMS_API_TOKEN = token;
  delete process.env.NEXTSMS_BASE_URL;
  vi.mocked(prisma.smsMessage.findFirst).mockResolvedValue({
    id: "sms-1",
    status: "SENT",
  } as never);
  vi.mocked(prisma.smsMessage.update).mockResolvedValue({} as never);
});

afterEach(() => {
  delete process.env.NEXTSMS_API_TOKEN;
  delete process.env.NEXTSMS_BASE_URL;
  vi.unstubAllGlobals();
});

describe("NextSMS delivery report sync", () => {
  it("does nothing without an API token", async () => {
    delete process.env.NEXTSMS_API_TOKEN;
    const fetchMock = mockReports([]);
    const result = await syncDeliveryReports();
    expect(result).toMatchObject({ checked: 0, updated: 0, skipped: "no-token" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks the reports inbox for uncollected results", async () => {
    const fetchMock = mockReports([]);
    await syncDeliveryReports(50);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://messaging-service.co.tz/api/v2/reports?size=50");
    expect(init.headers).toMatchObject({ authorization: `Bearer ${token}` });
  });

  it("marks a delivered message DELIVERED", async () => {
    mockReports([report("389729191752376950", "DELIVERED")]);
    const result = await syncDeliveryReports();
    expect(result).toMatchObject({ checked: 1, updated: 1 });
    expect(prisma.smsMessage.update).toHaveBeenCalledWith({
      where: { id: "sms-1" },
      data: { status: "DELIVERED", failureReason: null },
    });
  });

  it("records a terminal failure with the provider status", async () => {
    mockReports([report("42", "UNDELIVERABLE")]);
    await syncDeliveryReports();
    expect(prisma.smsMessage.update).toHaveBeenCalledWith({
      where: { id: "sms-1" },
      data: { status: "FAILED", failureReason: "NextSMS reported UNDELIVERABLE." },
    });
  });

  it("ignores intermediate statuses, unknown ids and final rows", async () => {
    mockReports([report("1", "PENDING"), report("2", "SENT")]);
    await syncDeliveryReports();
    expect(prisma.smsMessage.update).not.toHaveBeenCalled();

    vi.mocked(prisma.smsMessage.findFirst).mockResolvedValue(null);
    mockReports([report("not-ours", "DELIVERED")]);
    expect((await syncDeliveryReports()).updated).toBe(0);

    vi.mocked(prisma.smsMessage.findFirst).mockResolvedValue({
      id: "sms-1",
      status: "DELIVERED",
    } as never);
    mockReports([report("3", "DELIVERED")]);
    expect((await syncDeliveryReports()).updated).toBe(0);
  });

  it("reports an HTTP failure without throwing", async () => {
    mockReports([], 401);
    await expect(syncDeliveryReports()).resolves.toMatchObject({ skipped: "http-401" });
  });
});
