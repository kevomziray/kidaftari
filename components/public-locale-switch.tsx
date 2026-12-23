"use client";

import { useRouter } from "next/navigation";
import { AUTH_COPY, PUBLIC_LOCALE_COOKIE, otherLocale, type PublicLocale } from "@/lib/public-copy";

/** Accessible language switch for authentication and recovery pages. */
export function PublicLocaleSwitch({
  locale,
  className = "auth-lang",
}: {
  locale: PublicLocale;
  className?: string;
}) {
  const router = useRouter();
  const target = otherLocale(locale);
  const copy = AUTH_COPY[locale];

  function switchLocale() {
    document.cookie = `${PUBLIC_LOCALE_COOKIE}=${target}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = target;
    router.refresh();
  }

  return (
    <button type="button" className={className} onClick={switchLocale} aria-label={copy.switchAria}>
      {copy.switchLabel}
    </button>
  );
}
