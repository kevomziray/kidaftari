import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSmsProvider, toNextSmsMsisdn } from "@/lib/sms";

const token = "test-nextsms-token";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// Written as raw text on purpose: 7391827364512378881 is larger than
// Number.MAX_SAFE_INTEGER, so building this object in JS would already round it.
const exactId = "7391827364512378881";
const acceptedRaw = `{"messages":[{"to":"255745114431","status":{"groupId":18,"groupName":"PENDING","id":51,"name":"ENROUTE (SENT)"},"messageId":${exactId},"message":"Hello","smsCount":1,"price":20}]}`;

function textResponse(body: string, status = 200) {
  return new Response(body, { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  process.env.SMS_PROVIDER = "nextsms";
  process.env.NEXTSMS_API_TOKEN = token;
  process.env.NEXTSMS_SENDER_ID = "KIDAFTARI";
  delete process.env.NEXTSMS_BASE_URL;
});

afterEach(() => {
  delete process.env.SMS_PROVIDER;
  delete process.env.NEXTSMS_API_TOKEN;
  delete process.env.NEXTSMS_SENDER_ID;
  delete process.env.NEXTSMS_BASE_URL;
  vi.unstubAllGlobals();
});

describe("NextSMS provider", () => {
  it("posts to the v2 single endpoint with bearer auth and a normalised number", async () => {
    const fetchMock = vi.fn().mockResolvedValue(textResponse(acceptedRaw));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getSmsProvider().send({
      to: "+255745114431",
      body: "Hello from KIDAFTARI",
      senderId: "KIDAFTARI",
      clientReference: "reminder 123/abc",
    });

    expect(result.providerMessageId).toBe(exactId);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://messaging-service.co.tz/api/sms/v2/text/single");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "content-type": "application/json",
    });
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      from: "KIDAFTARI",
      to: ["255745114431"],
      text: "Hello from KIDAFTARI",
    });
    expect(body.reference).toBe("reminder123abc");
  });

  it("keeps the 64-bit messageId exact instead of rounding it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(textResponse(acceptedRaw)));
    const result = await getSmsProvider().send({
      to: "255745114431",
      body: "Hello",
      clientReference: "ref-1",
    });
    // 7391827364512378881 cannot survive a double; as a string it is exact.
    expect(result.providerMessageId).toBe(exactId);
  });

  it("raises the provider reason when NextSMS rejects a recipient with HTTP 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          messages: [
            {
              to: "255745114431",
              status: {
                groupId: 19,
                groupName: "REJECTED",
                id: 56,
                name: "REJECTED_SOURCE",
                description: "Sender ID not registered",
              },
            },
          ],
        }),
      ),
    );

    await expect(
      getSmsProvider().send({ to: "255745114431", body: "Hi", clientReference: "ref-2" }),
    ).rejects.toThrow(/REJECTED_SOURCE/);
  });

  it("reports HTTP failures without leaking the token", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { success: false, status: 401, message: "Not Authorized, Customer Error" },
            401,
          ),
        ),
    );

    const error = await getSmsProvider()
      .send({ to: "255745114431", body: "Hi", clientReference: "ref-3" })
      .catch((caught: Error) => caught);

    expect(String(error)).toContain("HTTP 401");
    expect(String(error)).toContain("Not Authorized");
    expect(String(error)).not.toContain(token);
  });

  it("refuses to send without an API token", async () => {
    delete process.env.NEXTSMS_API_TOKEN;
    await expect(
      getSmsProvider().send({ to: "255745114431", body: "Hi", clientReference: "ref-4" }),
    ).rejects.toThrow(/NEXTSMS_API_TOKEN/);
  });

  it("normalises local and international Tanzania numbers", () => {
    expect(toNextSmsMsisdn("+255745114431")).toBe("255745114431");
    expect(toNextSmsMsisdn("255745114431")).toBe("255745114431");
    expect(toNextSmsMsisdn("0745114431")).toBe("255745114431");
    expect(toNextSmsMsisdn("745114431")).toBe("255745114431");
    expect(toNextSmsMsisdn("12345")).toBeNull();
  });

  it("reports itself as NEXTSMS so delivered rows are attributable", () => {
    expect(getSmsProvider().name).toBe("NEXTSMS");
  });
});
