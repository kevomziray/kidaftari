import { timingSafeEqual } from "crypto";
import { normalizeTanzanianPhone } from "@/lib/phone";

export { normalizeTanzanianPhone };

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function cleanText(value: FormDataEntryValue | null, maxLength: number) {
  return String(value ?? "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLength);
}
