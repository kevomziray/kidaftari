/**
 * Provision an isolated KREDOO platform-admin account (admin_users).
 *
 * Usage:
 *   PLATFORM_ADMIN_PASSWORD='<strong password>' node --env-file=.env --import tsx \
 *     scripts/platform-admin-create.ts --email=ops@example.com --name="Ops Owner" \
 *     --role=PLATFORM_OWNER
 *
 * Add --reset to update an existing account's password and role.
 * Never pass the password as a command-line argument; it is read from the
 * PLATFORM_ADMIN_PASSWORD environment variable for this command only.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ADMIN_ROLE_IDS, isAdminRole } from "../lib/admin/roles";

const prisma = new PrismaClient();

function arg(name: string) {
  const prefix = `--${name}=`;
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length);
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  const role = arg("role") ?? "PLATFORM_OWNER";
  const reset = process.argv.includes("--reset");
  const password = process.env.PLATFORM_ADMIN_PASSWORD;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Provide --email=<valid email>.");
  }
  if (!name) throw new Error("Provide --name=<display name>.");
  if (!isAdminRole(role)) {
    throw new Error(`--role must be one of: ${ADMIN_ROLE_IDS.join(", ")}.`);
  }
  if (!password || password.length < 12) {
    throw new Error(
      "Set PLATFORM_ADMIN_PASSWORD to a password of at least 12 characters for this command.",
    );
  }

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing && !reset) {
    throw new Error("An admin with that email already exists. Pass --reset to update it.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  if (existing) {
    await prisma.adminUser.update({
      where: { email },
      data: { name, role, passwordHash, active: true },
    });
    await prisma.adminSession.updateMany({
      where: { adminId: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    console.log(`Updated platform admin ${email} (${role}); existing sessions revoked.`);
  } else {
    await prisma.adminUser.create({
      data: { email, name, role, passwordHash },
    });
    console.log(`Created platform admin ${email} (${role}).`);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "Could not provision admin.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
