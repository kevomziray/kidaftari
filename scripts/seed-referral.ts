import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";

/**
 * Seeds the Kredoo programme and creates a referral code for the pilot shop so
 * the link can be tested immediately. Mirrors lib/referrals/kernel.ts.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function codeFor(participantId: string) {
  const digest = createHash("sha256").update(participantId).digest();
  let code = "";
  for (let i = 0; i < 7; i += 1) code += ALPHABET[digest[i] % ALPHABET.length];
  return code;
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await prisma.referralProgram.upsert({
      where: { id: "kredoo" },
      create: {
        id: "kredoo",
        name: "Kredoo shops",
        rewardReferrerUnits: 100,
        rewardRefereeUnits: 50,
        vestingDays: 14,
        monthlyRewardCap: 10,
        minQualifyingAmountTzs: 2500,
      },
      update: {},
    });

    const shop = await prisma.business.findFirst({
      where: { businessName: "Kelvin Shop" },
      select: { id: true, businessName: true },
    });
    if (!shop) {
      console.log("Kelvin Shop not found");
      return;
    }

    let code = codeFor(shop.id);
    const clash = await prisma.referralCode.findUnique({ where: { code } });
    if (clash && clash.participantId !== shop.id) {
      code = `${code.slice(0, 6)}X`;
    }
    await prisma.referralCode.upsert({
      where: { code },
      create: { programId: "kredoo", participantId: shop.id, code },
      update: {},
    });
    console.log(`${shop.businessName} referral link: https://kredoo.avast.co.tz/r/${code}`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
