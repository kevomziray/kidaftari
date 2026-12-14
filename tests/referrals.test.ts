import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    referralProgram: { findUnique: vi.fn(), upsert: vi.fn() },
    referralCode: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    referral: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
    },
  },
}));

import {
  attribute,
  getOrCreateCode,
  qualify,
  registerRewardAdapter,
  vestDue,
} from "@/lib/referrals/kernel";
import { prisma } from "@/lib/prisma";

const grant = vi.fn();
const reverse = vi.fn();
const PROGRAM = "test-app";

beforeEach(() => {
  vi.resetAllMocks();
  registerRewardAdapter(PROGRAM, { grant, reverse });
});

describe("referral codes", () => {
  it("returns the existing code and reuses it", async () => {
    vi.mocked(prisma.referralCode.findFirst).mockResolvedValue({ code: "ABC2345" } as never);
    await expect(getOrCreateCode(PROGRAM, "participant-1")).resolves.toBe("ABC2345");
    expect(prisma.referralCode.create).not.toHaveBeenCalled();
  });

  it("creates a deterministic code when none exists", async () => {
    vi.mocked(prisma.referralCode.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.referralCode.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.referralCode.create).mockResolvedValue({} as never);

    const first = await getOrCreateCode(PROGRAM, "participant-1");
    expect(first).toHaveLength(7);
    expect(first).toMatch(/^[A-Z2-9]+$/);
  });
});

describe("attribution", () => {
  it("refuses a self-referral", async () => {
    vi.mocked(prisma.referralProgram.findUnique).mockResolvedValue({
      active: true,
      rewardReferrerUnits: 100,
      rewardRefereeUnits: 50,
    } as never);
    vi.mocked(prisma.referralCode.findFirst).mockResolvedValue({
      code: "ABC2345",
      participantId: "same-business",
    } as never);

    await expect(
      attribute({ programId: PROGRAM, refereeId: "same-business", code: "ABC2345" }),
    ).resolves.toBeNull();
    expect(prisma.referral.create).not.toHaveBeenCalled();
  });

  it("creates a pending referral for a new participant", async () => {
    vi.mocked(prisma.referralProgram.findUnique).mockResolvedValue({
      active: true,
      rewardReferrerUnits: 100,
      rewardRefereeUnits: 50,
    } as never);
    vi.mocked(prisma.referralCode.findFirst).mockResolvedValue({
      code: "ABC2345",
      participantId: "referrer-1",
    } as never);
    vi.mocked(prisma.referral.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.referral.create).mockResolvedValue({ id: "ref-1" } as never);

    await attribute({ programId: PROGRAM, refereeId: "referee-1", code: "abc2345" });
    expect(prisma.referral.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          referrerId: "referrer-1",
          refereeId: "referee-1",
          rewardReferrerUnits: 100,
          rewardRefereeUnits: 50,
        }),
      }),
    );
  });

  it("grants the newcomer bonus at signup when the programme allows it", async () => {
    vi.mocked(prisma.referralProgram.findUnique).mockResolvedValue({
      active: true,
      rewardReferrerUnits: 100,
      rewardRefereeUnits: 50,
      refereeGrantOnJoin: true,
      monthlyRewardCap: 10,
    } as never);
    vi.mocked(prisma.referralCode.findFirst).mockResolvedValue({
      code: "ABC2345",
      participantId: "referrer-1",
    } as never);
    vi.mocked(prisma.referral.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.referral.count).mockResolvedValue(0);
    vi.mocked(prisma.referral.create).mockResolvedValue({ id: "ref-9" } as never);
    vi.mocked(prisma.referral.update).mockResolvedValue({} as never);
    grant.mockResolvedValue(undefined);

    await attribute({ programId: PROGRAM, refereeId: "referee-9", code: "ABC2345" });
    expect(grant).toHaveBeenCalledWith(
      "referee-9",
      50,
      expect.objectContaining({ referralId: "ref-9", reason: "referral_referee_join" }),
    );
    expect(prisma.referral.update).toHaveBeenCalledWith({
      where: { id: "ref-9" },
      data: { refereeGrantedAt: expect.any(Date) },
    });
  });
  it("does not reward the same participant twice", async () => {
    vi.mocked(prisma.referralProgram.findUnique).mockResolvedValue({
      active: true,
      rewardReferrerUnits: 100,
      rewardRefereeUnits: 50,
    } as never);
    vi.mocked(prisma.referralCode.findFirst).mockResolvedValue({
      code: "ABC2345",
      participantId: "referrer-1",
    } as never);
    vi.mocked(prisma.referral.findFirst).mockResolvedValue({ id: "existing" } as never);

    await expect(
      attribute({ programId: PROGRAM, refereeId: "referee-1", code: "ABC2345" }),
    ).resolves.toBeNull();
  });
});

describe("qualification", () => {
  const program = {
    active: true,
    vestingDays: 14,
    monthlyRewardCap: 10,
    minQualifyingAmountTzs: 2500,
  };

  it("ignores a payment below the minimum", async () => {
    vi.mocked(prisma.referralProgram.findUnique).mockResolvedValue(program as never);
    await expect(qualify(PROGRAM, "referee-1", 1000)).resolves.toBeNull();
    expect(prisma.referral.update).not.toHaveBeenCalled();
  });

  it("starts a 14-day vesting clock", async () => {
    vi.mocked(prisma.referralProgram.findUnique).mockResolvedValue(program as never);
    vi.mocked(prisma.referral.findFirst).mockResolvedValue({
      id: "ref-1",
      referrerId: "referrer-1",
    } as never);
    vi.mocked(prisma.referral.count).mockResolvedValue(0);
    vi.mocked(prisma.referral.update).mockResolvedValue({} as never);

    await qualify(PROGRAM, "referee-1", 8000);
    const update = vi.mocked(prisma.referral.update).mock.calls[0][0] as {
      data: { status: string; vestAt: Date };
    };
    expect(update.data.status).toBe("QUALIFIED");
    const days = (update.data.vestAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(13.5);
    expect(days).toBeLessThan(14.5);
  });

  it("caps rewards once the monthly limit is reached", async () => {
    vi.mocked(prisma.referralProgram.findUnique).mockResolvedValue(program as never);
    vi.mocked(prisma.referral.findFirst).mockResolvedValue({
      id: "ref-1",
      referrerId: "referrer-1",
    } as never);
    vi.mocked(prisma.referral.count).mockResolvedValue(10);
    vi.mocked(prisma.referral.update).mockResolvedValue({} as never);

    await expect(qualify(PROGRAM, "referee-1", 8000)).resolves.toBeNull();
    expect(prisma.referral.update).toHaveBeenCalledWith({
      where: { id: "ref-1" },
      data: expect.objectContaining({ status: "CAPPED" }),
    });
  });
});

describe("vesting", () => {
  it("grants both sides and marks the referral rewarded", async () => {
    vi.mocked(prisma.referral.findMany).mockResolvedValue([
      {
        id: "ref-1",
        programId: PROGRAM,
        referrerId: "referrer-1",
        refereeId: "referee-1",
        rewardReferrerUnits: 100,
        rewardRefereeUnits: 50,
      },
    ] as never);
    vi.mocked(prisma.referral.update).mockResolvedValue({} as never);
    grant.mockResolvedValue(undefined);

    await expect(vestDue()).resolves.toBe(1);
    expect(grant).toHaveBeenCalledTimes(2);
    expect(grant).toHaveBeenCalledWith(
      "referrer-1",
      100,
      expect.objectContaining({ referralId: "ref-1" }),
    );
    expect(grant).toHaveBeenCalledWith(
      "referee-1",
      50,
      expect.objectContaining({ referralId: "ref-1" }),
    );
    expect(prisma.referral.update).toHaveBeenCalledWith({
      where: { id: "ref-1" },
      data: expect.objectContaining({ status: "REWARDED" }),
    });
  });

  it("leaves the referral qualified when granting fails", async () => {
    vi.mocked(prisma.referral.findMany).mockResolvedValue([
      {
        id: "ref-2",
        programId: PROGRAM,
        referrerId: "referrer-1",
        refereeId: "referee-1",
        rewardReferrerUnits: 100,
        rewardRefereeUnits: 50,
      },
    ] as never);
    grant.mockRejectedValue(new Error("db down"));

    await expect(vestDue()).resolves.toBe(0);
    expect(prisma.referral.update).not.toHaveBeenCalled();
  });
});
