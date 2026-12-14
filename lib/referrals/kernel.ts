import "server-only";

import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type {
  AttributeInput,
  ParticipantId,
  ProgramDefaults,
  ProgramId,
  RewardAdapter,
} from "@/lib/referrals/types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const adapters = new Map<ProgramId, RewardAdapter>();

export function registerRewardAdapter(programId: ProgramId, adapter: RewardAdapter) {
  adapters.set(programId, adapter);
}

function adapterFor(programId: ProgramId) {
  const adapter = adapters.get(programId);
  if (!adapter) throw new Error(`No reward adapter registered for programme ${programId}`);
  return adapter;
}

/** Deterministic, human-safe code derived from the participant id. */
function codeFor(participantId: ParticipantId) {
  const digest = createHash("sha256").update(participantId).digest();
  let code = "";
  for (let i = 0; i < 7; i += 1) code += CODE_ALPHABET[digest[i] % CODE_ALPHABET.length];
  return code;
}

export async function ensureProgram(programId: ProgramId, defaults: ProgramDefaults) {
  return prisma.referralProgram.upsert({
    where: { id: programId },
    create: { id: programId, ...defaults },
    update: {},
  });
}

export async function getOrCreateCode(programId: ProgramId, participantId: ParticipantId) {
  const existing = await prisma.referralCode.findFirst({
    where: { programId, participantId },
    select: { code: true },
  });
  if (existing) return existing.code;

  const base = codeFor(participantId);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = attempt === 0 ? base : `${base.slice(0, 6)}${CODE_ALPHABET[attempt]}`;
    const exists = await prisma.referralCode.findUnique({ where: { code }, select: { id: true } });
    if (exists) continue;
    await prisma.referralCode.create({ data: { programId, participantId, code } });
    return code;
  }
  throw new Error("Could not allocate a referral code.");
}

export async function resolveCode(programId: ProgramId, rawCode: string) {
  const code = rawCode.trim().toUpperCase().slice(0, 16);
  if (!code) return null;
  return prisma.referralCode.findFirst({
    where: { programId, code },
    select: { code: true, participantId: true },
  });
}

/**
 * Records that a new participant arrived through a code. Returns null when the
 * code is unknown, the programme is inactive, or the pairing looks abusive.
 */
export async function attribute(input: AttributeInput) {
  const program = await prisma.referralProgram.findUnique({
    where: { id: input.programId },
    select: {
      active: true,
      rewardReferrerUnits: true,
      rewardRefereeUnits: true,
      refereeGrantOnJoin: true,
      monthlyRewardCap: true,
    },
  });
  if (!program?.active) return null;

  const resolved = await resolveCode(input.programId, input.code);
  if (!resolved) return null;
  if (resolved.participantId === input.refereeId) return null;

  const existing = await prisma.referral.findFirst({
    where: { programId: input.programId, refereeId: input.refereeId },
    select: { id: true },
  });
  if (existing) return null;

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recentReferrals = await prisma.referral.count({
    where: {
      programId: input.programId,
      referrerId: resolved.participantId,
      createdAt: { gte: since },
      status: { not: "REVERSED" },
    },
  });
  const overCap = recentReferrals >= program.monthlyRewardCap;

  try {
    const referral = await prisma.referral.create({
      data: {
        programId: input.programId,
        code: resolved.code,
        referrerId: resolved.participantId,
        refereeId: input.refereeId,
        rewardReferrerUnits: program.rewardReferrerUnits,
        rewardRefereeUnits: program.rewardRefereeUnits,
        ...(overCap ? { status: "CAPPED" as const, note: "Monthly reward cap reached." } : {}),
      },
    });

    // The newcomer's share is a welcome bonus, granted at signup so the promise
    // on the dashboard is true. The referrer is still paid only after a payment.
    if (!overCap && program.refereeGrantOnJoin) {
      try {
        await adapterFor(input.programId).grant(input.refereeId, program.rewardRefereeUnits, {
          reason: "referral_referee_join",
          referralId: referral.id,
        });
        await prisma.referral.update({
          where: { id: referral.id },
          data: { refereeGrantedAt: new Date() },
        });
        return { ...referral, refereeGrantedAt: new Date() };
      } catch (error) {
        // Leave it ungranted; vesting will give it later.
        console.error("Newcomer referral bonus failed", referral.id, error);
      }
    }
    return referral;
  } catch {
    // Unique constraint: the same participant cannot be referred twice.
    return null;
  }
}

/**
 * A successful payment qualifies a pending referral and starts the vesting
 * clock. Rewards are never granted at signup.
 */
export async function qualify(programId: ProgramId, refereeId: ParticipantId, amountTzs: number) {
  const program = await prisma.referralProgram.findUnique({
    where: { id: programId },
  });
  if (!program?.active) return null;
  if (amountTzs < program.minQualifyingAmountTzs) return null;

  const referral = await prisma.referral.findFirst({
    where: { programId, refereeId, status: "PENDING" },
  });
  if (!referral) return null;

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const recentRewards = await prisma.referral.count({
    where: {
      programId,
      referrerId: referral.referrerId,
      status: { in: ["QUALIFIED", "REWARDED"] },
      createdAt: { gte: since },
    },
  });

  if (recentRewards >= program.monthlyRewardCap) {
    await prisma.referral.update({
      where: { id: referral.id },
      data: { status: "CAPPED", qualifiedAt: new Date(), note: "Monthly reward cap reached." },
    });
    return null;
  }

  const vestAt = new Date(Date.now() + program.vestingDays * 24 * 60 * 60 * 1000);
  return prisma.referral.update({
    where: { id: referral.id },
    data: { status: "QUALIFIED", qualifiedAt: new Date(), vestAt },
  });
}

/** Grants every referral whose hold has elapsed. Safe to call repeatedly. */
export async function vestDue(now = new Date()) {
  const due = await prisma.referral.findMany({
    where: { status: "QUALIFIED", vestAt: { lte: now } },
    take: 100,
  });

  let granted = 0;
  for (const referral of due) {
    try {
      const adapter = adapterFor(referral.programId);
      await adapter.grant(referral.referrerId, referral.rewardReferrerUnits, {
        reason: "referral_referrer",
        referralId: referral.id,
      });
      if (!referral.refereeGrantedAt) {
        await adapter.grant(referral.refereeId, referral.rewardRefereeUnits, {
          reason: "referral_referee",
          referralId: referral.id,
        });
      }
      await prisma.referral.update({
        where: { id: referral.id },
        data: { status: "REWARDED", rewardedAt: new Date() },
      });
      granted += 1;
    } catch (error) {
      // Leave it qualified so the next run retries.
      console.error("Referral vesting failed", referral.id, error);
    }
  }
  return granted;
}

export async function reverse(referralId: string, note: string) {
  const referral = await prisma.referral.findUnique({ where: { id: referralId } });
  if (!referral || referral.status !== "REWARDED") return null;

  const adapter = adapterFor(referral.programId);
  await adapter.reverse(referral.referrerId, referral.rewardReferrerUnits, {
    reason: "referral_reversed",
    referralId: referral.id,
  });
  if (referral.refereeGrantedAt) {
    await adapter.reverse(referral.refereeId, referral.rewardRefereeUnits, {
      reason: "referral_reversed",
      referralId: referral.id,
    });
  }

  return prisma.referral.update({
    where: { id: referral.id },
    data: { status: "REVERSED", reversedAt: new Date(), note: note.slice(0, 255) },
  });
}

export async function statsFor(programId: ProgramId, participantId: ParticipantId) {
  const [joined, qualified, rewarded, credited] = await Promise.all([
    prisma.referral.count({ where: { programId, referrerId: participantId } }),
    prisma.referral.count({
      where: { programId, referrerId: participantId, status: "QUALIFIED" },
    }),
    prisma.referral.count({
      where: { programId, referrerId: participantId, status: "REWARDED" },
    }),
    prisma.referral.aggregate({
      where: { programId, referrerId: participantId, status: "REWARDED" },
      _sum: { rewardReferrerUnits: true },
    }),
  ]);
  return { joined, qualified, rewarded, creditedUnits: credited._sum.rewardReferrerUnits ?? 0 };
}
