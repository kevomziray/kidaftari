import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/heartbeat", () => ({ recordCronRun: vi.fn() }));
vi.mock("@/lib/sms-worker", () => ({ runReminderAndSmsWorker: vi.fn() }));
vi.mock("@/lib/referrals/kredoo", () => ({ vestKredooReferrals: vi.fn() }));
vi.mock("@/lib/renewals", () => ({ runRenewalCycle: vi.fn() }));
vi.mock("@/lib/email-worker", () => ({ runEmailWorker: vi.fn() }));

import { GET, POST } from "@/app/api/cron/route";
import { runReminderAndSmsWorker } from "@/lib/sms-worker";

const secret = "test-cron-secret-at-least-32-characters-long";
const url = "http://localhost:3000/api/cron";
const runId = "5f1d3c1a-0b7e-4c1e-9f5a-2f7b8c9d0e11";

function request(headers: Record<string, string> = {}) {
  return new Request(url, { headers });
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.CRON_SECRET = secret;
  vi.mocked(runReminderAndSmsWorker).mockResolvedValue({
    queued: 2,
    cancelled: 1,
    sent: 2,
    failed: 0,
    checked: 1,
    updated: 1,
    skipped: "",
    runId,
  });
});

afterEach(() => {
  delete process.env.CRON_SECRET;
});

describe("scheduler endpoint", () => {
  it("is disabled when CRON_SECRET is not configured", async () => {
    delete process.env.CRON_SECRET;
    const response = await GET(request({ authorization: `Bearer ${secret}` }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("CRON_SECRET") });
    expect(runReminderAndSmsWorker).not.toHaveBeenCalled();
  });

  it("rejects missing, malformed and wrong credentials without running the worker", async () => {
    const attempts: Record<string, string>[] = [
      {},
      { authorization: "Bearer" },
      { authorization: "Basic abc" },
      { authorization: "Bearer wrong-secret" },
      { authorization: `Bearer ${secret}x` },
    ];
    for (const headers of attempts) {
      const response = await GET(request(headers));
      expect(response.status).toBe(401);
    }
    expect(runReminderAndSmsWorker).not.toHaveBeenCalled();
  });

  it("runs the worker and returns its summary for a valid bearer token", async () => {
    const response = await GET(request({ authorization: `Bearer ${secret}` }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true,
      queued: 2,
      cancelled: 1,
      sent: 2,
      failed: 0,
      checked: 1,
      updated: 1,
      skipped: "",
      runId,
    });
    expect(runReminderAndSmsWorker).toHaveBeenCalledOnce();
  });

  it("also accepts POST so external schedulers can trigger it", async () => {
    const response = await POST(request({ authorization: `Bearer ${secret}` }));
    expect(response.status).toBe(200);
    expect(runReminderAndSmsWorker).toHaveBeenCalledOnce();
  });

  it("reports a failed run without leaking the underlying error", async () => {
    vi.mocked(runReminderAndSmsWorker).mockRejectedValue(
      new Error("connection string postgres://user:secret@host"),
    );
    const response = await GET(request({ authorization: `Bearer ${secret}` }));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toEqual({ error: "Worker run failed." });
    expect(JSON.stringify(body)).not.toContain("secret@host");
  });
});
