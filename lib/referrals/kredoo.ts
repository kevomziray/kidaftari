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

function phoneKey(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : "";
}

/**
 * Attributes a shop to a referrer unless the two shops look like the same
 * owner (shared phone or email), which is how self-referral farming starts.
 */
export async function attributeKredooSignup(
  businessId: string,
  code: string,
  contact?: { phone?: string | null; email?: string | null },
) {
  await prepare();
  const resolved = await resolveCode(KREDOO_PROGRAM, code);
  if (!resolved) return null;

  if (contact?.phone || contact?.email) {
    const [referrer, owner] = await Promise.all([
      prisma.business.findUnique({
        where: { id: resolved.participantId },
        select: { businessPhone: true, businessEmail: true },
      }),
      prisma.user.findFirst({
        where: { businessId: resolved.participantId, role: "OWNER" },
        select: { phone: true, email: true },
      }),
    ]);

    const newPhone = phoneKey(contact.phone);
    const samePhone =
      newPhone !== "" &&
      [referrer?.businessPhone, owner?.phone].some((value) => phoneKey(value) === newPhone);
    const newEmail = contact.email?.trim().toLowerCase() ?? "";
    const sameEmail =
      newEmail !== "" &&
      [referrer?.businessEmail, owner?.email].some(
        (value) => (value ?? "").trim().toLowerCase() === newEmail,
      );

    if (samePhone || sameEmail) return null;
  }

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
