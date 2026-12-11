import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { smsMessage: { findMany: vi.fn(), update: vi.fn() } },
}));

import { syncDeliveryReports } from "@/lib/sms-reports";
import { prisma } from "@/lib/prisma";

const token = "test-nextsms-token";
const pendingId = "389729191752376950";

function logRow(messageId: string, groupName: string) {
  return { messageId, status: { groupName } };
}

function mockLogs(results: unknown[], status = 200) {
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
  vi.mocked(prisma.smsMessage.findMany).mockResolvedValue([
    { id: "sms-1", providerMessageId: pendingId },
  ] as never);
  vi.mocked(prisma.smsMessage.update).mockResolvedValue({} as never);
});

afterEach(() => {
  delete process.env.NEXTSMS_API_TOKEN;
  delete process.env.NEXTSMS_BASE_URL;
  vi.unstubAllGlobals();
});

describe("NextSMS delivery state sync", () => {
  it("does nothing without an API token", async () => {
    delete process.env.NEXTSMS_API_TOKEN;
    const fetchMock = mockLogs([]);
    const result = await syncDeliveryReports();
    expect(result).toMatchObject({ checked: 0, updated: 0, skipped: "no-token" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads recent logs and only considers messages still waiting", async () => {
    const fetchMock = mockLogs([]);
    await syncDeliveryReports(50);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/v2/logs?limit=50&sentSince=");
    expect(init.headers).toMatchObject({ authorization: `Bearer ${token}` });
    expect(prisma.smsMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { provider: "NEXTSMS", status: "SENT" } }),
    );
  });

  it("marks a delivered message DELIVERED", async () => {
    mockLogs([logRow(pendingId, "DELIVERED")]);
    const result = await syncDeliveryReports();
    expect(result).toMatchObject({ checked: 1, updated: 1 });
    expect(prisma.smsMessage.update).toHaveBeenCalledWith({
      where: { id: "sms-1" },
      data: { status: "DELIVERED", failureReason: null },
    });
  });

  it("records a terminal failure with the provider status", async () => {
    mockLogs([logRow(pendingId, "UNDELIVERABLE")]);
    await syncDeliveryReports();
    expect(prisma.smsMessage.update).toHaveBeenCalledWith({
      where: { id: "sms-1" },
      data: { status: "FAILED", failureReason: "NextSMS reported UNDELIVERABLE." },
    });
  });

  it("ignores intermediate statuses and messages belonging to other systems", async () => {
    mockLogs([logRow(pendingId, "PENDING"), logRow("someone-else", "DELIVERED")]);
    const result = await syncDeliveryReports();
    expect(result.updated).toBe(0);
    expect(prisma.smsMessage.update).not.toHaveBeenCalled();
  });

  it("reports an HTTP failure without throwing", async () => {
    mockLogs([], 401);
    await expect(syncDeliveryReports()).resolves.toMatchObject({ skipped: "http-401" });
  });
});
