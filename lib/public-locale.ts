import "server-only";

import { cookies } from "next/headers";
import { PUBLIC_LOCALE_COOKIE, resolvePublicLocale, type PublicLocale } from "@/lib/public-copy";

/** Locale for public/auth pages and their server actions. Defaults to Swahili. */
export async function getPublicLocale(): Promise<PublicLocale> {
  try {
    const store = await cookies();
    return resolvePublicLocale(store.get(PUBLIC_LOCALE_COOKIE)?.value);
  } catch {
    return "sw";
  }
}
