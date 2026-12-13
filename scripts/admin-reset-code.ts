import { PrismaClient } from "@prisma/client";
import { createHmac, randomInt } from "node:crypto";

/**
 * Mints a one-time platform admin recovery code.
 *
 * Use this when the admin has no recovery phone (the usual case for a single
 * operator account): the code is printed here and entered on
 * /admin/reset-password. Codes expire in 15 minutes and only the hash is stored.
 */
async function main() {
  const emailFlag = process.argv.indexOf("--email");
  const email =
    (emailFlag >= 0 ? process.argv[emailFlag + 1] : process.env.ADMIN_EMAIL) ?? "admin@avast.co.tz";

  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    console.error("AUTH_SECRET is missing. Run through the package script.");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const admin = await prisma.platformAdmin.findFirst({
      where: { email: email.trim().toLowerCase(), active: true },
      select: { id: true, email: true },
    });
    if (!admin) {
      console.error(`No active platform admin with email ${email}`);
      process.exit(1);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const codeHash = createHmac("sha256", secret).update(code).digest("hex");

    await prisma.platformResetCode.updateMany({
      where: { adminId: admin.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await prisma.platformResetCode.create({
      data: {
        adminId: admin.id,
        codeHash,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    console.log("");
    console.log(`Admin: ${admin.email}`);
    console.log(`Code:  ${code}`);
    console.log("Valid for 15 minutes. Enter it at /admin/reset-password.");
    console.log("");
  } finally {
    await prisma.$disconnect();
  }
}

void main();
