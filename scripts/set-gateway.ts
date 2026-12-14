import fs from "node:fs";
import path from "node:path";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

/**
 * Loads the PalmPesa credentials from the operator-supplied notes file into the
 * gateway settings row, encrypted. Prints only non-secret facts.
 *
 * Encryption matches lib/crypto.ts (AES-256-GCM, key = sha256(AUTH_SECRET));
 * it is duplicated here because that module pulls in the server-only guard.
 */
function encryptSecret(plain: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is missing");
  const key = createHash("sha256").update(secret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

async function main() {
  const source = path.join(process.cwd(), "Payment gateway.txt");
  const text = fs.readFileSync(source, "utf8");

  const token = /API Token:\s*(\S+)/i.exec(text)?.[1];
  const baseUrl = /Base URL:\s*(\S+)/i.exec(text)?.[1] ?? "https://palmpesa.co.tz";
  if (!token) {
    console.error("No API token found in Payment gateway.txt");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    await prisma.paymentGatewaySetting.upsert({
      where: { id: "singleton" },
      create: {
        id: "singleton",
        provider: "palmpesa",
        baseUrl,
        apiTokenEncrypted: encryptSecret(token),
      },
      update: {
        provider: "palmpesa",
        baseUrl,
        apiTokenEncrypted: encryptSecret(token),
      },
    });
    console.log(`Gateway set to PalmPesa (${baseUrl}); token length ${token.length}.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
