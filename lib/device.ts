import "server-only";

import { headers } from "next/headers";

export type RequestDevice = {
  userAgent: string | null;
  ipAddress: string | null;
};

/** Best-effort device identity for a server action or route handler. */
export async function requestDevice(): Promise<RequestDevice> {
  try {
    const store = await headers();
    const userAgent = store.get("user-agent")?.slice(0, 500) ?? null;
    const forwarded = store.get("x-forwarded-for")?.split(",")[0]?.trim();
    const ipAddress = (forwarded || store.get("x-real-ip"))?.slice(0, 64) ?? null;
    return { userAgent, ipAddress };
  } catch {
    return { userAgent: null, ipAddress: null };
  }
}

/** A short, human label for a user agent string. */
export function deviceLabel(userAgent: string | null | undefined) {
  const ua = userAgent ?? "";
  if (!ua) return "Unknown device";
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  if (/android/i.test(ua)) return "Android phone";
  if (/windows/i.test(ua)) return "Windows computer";
  if (/macintosh|mac os/i.test(ua)) return "Mac";
  if (/linux/i.test(ua)) return "Linux computer";
  return "Unknown device";
}
