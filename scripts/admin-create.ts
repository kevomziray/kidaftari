import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import readline from "node:readline";

const prisma = new PrismaClient();

function arg(name: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function ask(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** Reads a password without echoing it to the terminal. */
function askHidden(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return new Promise((resolve) => {
      let data = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => (data += chunk));
      process.stdin.on("end", () => resolve(data.trim()));
    });
  }
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    const mutable = rl as unknown as {
      _writeToOutput?: (value: string) => void;
      output?: NodeJS.WriteStream;
    };
    const original = mutable._writeToOutput?.bind(rl);
    mutable._writeToOutput = (value: string) => {
      if (value.includes("\n")) original?.(value);
    };
    process.stdout.write(prompt);
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

async function main() {
  const email = (arg("email") ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const name = arg("name") ?? process.env.ADMIN_NAME ?? "Administrator";
  if (!email.includes("@")) {
    throw new Error("Pass --email you@example.com");
  }

  let password = process.env.ADMIN_PASSWORD ?? "";
  if (!password) {
    password = await askHidden("Password: ");
    const confirm = await askHidden("Confirm password: ");
    if (password !== confirm) throw new Error("Passwords did not match.");
  }
  if (password.length < 10) {
    throw new Error("Use at least 10 characters for a platform administrator.");
  }

  const existing = await prisma.platformAdmin.findUnique({ where: { email } });
  if (existing && !process.argv.includes("--force")) {
    const answer = await ask(`An admin with ${email} exists. Reset the password? [y/N] `);
    if (!/^y/i.test(answer)) {
      console.log("Cancelled.");
      return;
    }
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.platformAdmin.upsert({
    where: { email },
    create: { email, name, passwordHash, active: true },
    update: { name, passwordHash, active: true },
    select: { id: true, email: true, name: true },
  });

  await prisma.platformAudit.create({
    data: {
      adminId: admin.id,
      action: existing ? "ADMIN_PASSWORD_RESET" : "ADMIN_CREATED",
      entityType: "PlatformAdmin",
      entityId: admin.id,
      description: existing
        ? "Password reset from the command line."
        : "Administrator created from the command line.",
    },
  });

  console.log(`${existing ? "Updated" : "Created"} admin ${admin.email} (${admin.id}).`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
