import "server-only";

import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import {
  attribute,
  ensureProgram,
  getOrCreateCode,
  qualify,
  registerRewardAdapter,
  reverse,
  resolveCode,
  statsFor,
  vestDue,
} from "@/lib/referrals/kernel";
import type { RewardAdapter } from "@/lib/referrals/types";

export const KREDOO_PROGRAM = "kredoo";

/** Kredoo rewards are SMS credits on the shop's wallet. */
const kredooRewards: RewardAdapter = {
  async grant(participantId, units, context) {
    await prisma.business.update({
      where: { id: participantId },
      data: { smsCredits: { increment: units } },
    });
    await writeAuditLog({
      businessId: participantId,
      action: "REFERRAL_REWARD_GRANTED",
      entityType: "Business",
      entityId: participantId,
      description: `Referral reward: ${units} SMS credits.`,
      metadata: { units, referralId: context.referralId, reason: context.reason },
    });
  },

  async reverse(participantId, units, context) {
    await prisma.business.updateMany({
      where: { id: participantId, smsCredits: { gte: units } },
      data: { smsCredits: { decrement: units } },
    });
    await writeAuditLog({
      businessId: participantId,
      action: "REFERRAL_REWARD_REVERSED",
      entityType: "Business",
      entityId: participantId,
      description: `Referral reward reversed: ${units} SMS credits.`,
      metadata: { units, referralId: context.referralId, reason: context.reason },
    });
  },
};

let ready: Promise<unknown> | null = null;

function prepare() {
  if (!ready) {
    registerRewardAdapter(KREDOO_PROGRAM, kredooRewards);
    ready = ensureProgram(KREDOO_PROGRAM, {
      name: "Kredoo shops",
      rewardReferrerUnits: 100,
      rewardRefereeUnits: 50,
      vestingDays: 14,
      monthlyRewardCap: 10,
      minQualifyingAmountTzs: 2500,
    });
  }
  return ready;
}

export async function kredooReferralCode(businessId: string) {
  await prepare();
  return getOrCreateCode(KREDOO_PROGRAM, businessId);
}

export async function resolveKredooCode(code: string) {
  await prepare();
  return resolveCode(KREDOO_PROGRAM, code);
}

export async function attributeKredooSignup(businessId: string, code: string) {
  await prepare();
  return attribute({ programId: KREDOO_PROGRAM, refereeId: businessId, code });
}

export async function qualifyKredooPayment(businessId: string, amountTzs: number) {
  await prepare();
  return qualify(KREDOO_PROGRAM, businessId, amountTzs);
}

export async function vestKredooReferrals() {
  await prepare();
  return vestDue();
}

export async function kredooReferralStats(businessId: string) {
  await prepare();
  return statsFor(KREDOO_PROGRAM, businessId);
}

export async function reverseKredooReferral(referralId: string, note: string) {
  await prepare();
  return reverse(referralId, note);
}