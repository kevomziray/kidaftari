import "server-only";

import type { Locale, Plan } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PLANS } from "@/lib/plans";
import { getSmsProvider } from "@/lib/sms";

const DAY_MS = 24 * 60 * 60 * 1000;
export const RENEWAL_GRACE_DAYS = 3;

export type RenewalOutcome = {
  reminded: number;
  downgraded: number;
};

function whenText(date: Date, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "SW" ? "sw-TZ" : "en-TZ", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function renewalReminderText(input: {
  locale: Locale;
  businessName: string;
  plan: Plan;
  renewsAt: Date;
  daysLeft: number;
  expired?: boolean;
}) {
  const planName = PLANS[input.plan].name;
  const date = whenText(input.renewsAt, input.locale);
  if (input.expired) {
    if (input.locale === "SW") {
      return `KREDOO: Mpango wako wa ${planName} kwenye ${input.businessName} na uwezekano wa malipo umekwisha. Tumerudi kwenye Free. Lipa kwenye Billing kurejesha ${planName}.`;
    }
    return `KREDOO: The grace period for your ${planName} plan at ${input.businessName} has ended, so the shop is back on Free. Pay in Billing to restore ${planName}.`;
  }
  if (input.locale === "SW") {
    return `KREDOO: Mpango wako wa ${planName} kwenye ${input.businessName} unaisha ${date} (${
      input.daysLeft === 1 ? "leo/kesho" : "siku " + input.daysLeft
    }). Lipa kwenye Billing ili kuendelea.`;
  }
  return `KREDOO: Your ${planName} plan at ${input.businessName} ends on ${date} (${
    input.daysLeft === 1 ? "about 1 day" : "in " + input.daysLeft + " days"
  }). Pay in Billing to keep it.`;
}

async function textOwners(input: {
  businessId: string;
  businessName: string;
  plan: Plan;
  renewsAt: Date;
  daysLeft: number;
  expired?: boolean;
}) {
  const owners = await prisma.user.findMany({
    where: {
      businessId: input.businessId,
      role: "OWNER",
      active: true,
      phone: { not: null },
    },
    select: { phone: true, language: true },
    take: 3,
  });
  if (!owners.length) return;

  const provider = getSmsProvider();
  for (const owner of owners) {
    if (!owner.phone) continue;
    await provider
      .send({
        to: owner.phone,
        body: renewalReminderText({
          locale: owner.language,
          businessName: input.businessName,
          plan: input.plan,
          renewsAt: input.renewsAt,
          daysLeft: input.daysLeft,
          expired: input.expired,
        }),
        senderId: process.env.SMS_SENDER_ID ?? null,
        clientReference: `renewal-${input.businessId}`,
      })
      .catch((error) => console.error("Renewal SMS failed", input.businessId, error));
  }
}

/**
 * Sends renewal reminders seven days and one day before expiry, keeps the plan
 * for a three-day grace period, then returns the shop to Free. Customer records
 * and SMS credits are never touched.
 */
export async function runRenewalCycle(now = new Date()): Promise<RenewalOutcome> {
  const businesses = await prisma.business.findMany({
    where: { active: true, plan: { not: "FREE" }, planRenewsAt: { not: null } },
    select: {
      id: true,
      businessName: true,
      plan: true,
      planRenewsAt: true,
      renewalReminder7At: true,
      renewalReminder1At: true,
    },
    take: 500,
  });

  let reminded = 0;
  let downgraded = 0;

  for (const business of businesses) {
    const renewsAt = business.planRenewsAt;
    if (!renewsAt) continue;
    const daysLeft = (renewsAt.getTime() - now.getTime()) / DAY_MS;

    if (daysLeft > 0 && daysLeft <= 7 && !business.renewalReminder7At) {
      await textOwners({
        businessId: business.id,
        businessName: business.businessName,
        plan: business.plan,
        renewsAt,
        daysLeft: Math.max(1, Math.ceil(daysLeft)),
      });
      await prisma.business.update({
        where: { id: business.id },
        data: { renewalReminder7At: now },
      });
      reminded += 1;
    }

    if (daysLeft > 0 && daysLeft <= 1 && !business.renewalReminder1At) {
      await textOwners({
        businessId: business.id,
        businessName: business.businessName,
        plan: business.plan,
        renewsAt,
        daysLeft: Math.max(1, Math.ceil(daysLeft)),
      });
      await prisma.business.update({
        where: { id: business.id },
        data: { renewalReminder1At: now },
      });
      reminded += 1;
    }

    const graceEnds = new Date(renewsAt.getTime() + RENEWAL_GRACE_DAYS * DAY_MS);
    if (now.getTime() > graceEnds.getTime()) {
      await prisma.business.update({
        where: { id: business.id },
        data: {
          plan: "FREE",
          planRenewsAt: null,
          planDowngradedAt: now,
          renewalReminder7At: null,
          renewalReminder1At: null,
        },
      });
      await textOwners({
        businessId: business.id,
        businessName: business.businessName,
        plan: business.plan,
        renewsAt,
        daysLeft: 0,
        expired: true,
      });
      downgraded += 1;
    }
  }

  return { reminded, downgraded };
}
